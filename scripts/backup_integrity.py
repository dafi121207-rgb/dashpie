#!/usr/bin/env python3
"""Create or verify an encrypt-then-MAC tag for an OpenSSL salted backup."""

from __future__ import annotations

import argparse
import getpass
import hashlib
import hmac
import os
from pathlib import Path
import re
import sys
from typing import BinaryIO

PBKDF2_ITERATIONS = 600_000
HMAC_SALT_LABEL = b"\x00dashpie-production-backup-hmac-v1"
OPENSSL_MAGIC = b"Salted__"
CHUNK_SIZE = 1024 * 1024


class BackupIntegrityError(ValueError):
    """Raised when an encrypted backup or its HMAC sidecar is invalid."""


def _passphrase() -> bytes:
    value = os.environ.get("BACKUP_ENCRYPTION_PASSPHRASE")
    if value is None:
        value = getpass.getpass("Backup decryption passphrase: ")
    if not value:
        raise BackupIntegrityError("A non-empty backup passphrase is required.")
    return value.encode("utf-8")


def _salt_and_rewind(stream: BinaryIO) -> bytes:
    header = stream.read(16)
    if len(header) != 16 or header[:8] != OPENSSL_MAGIC:
        raise BackupIntegrityError(
            "Input is not an OpenSSL salted encryption file."
        )
    return header[8:16]


def _derive_hmac_key(passphrase: bytes, salt: bytes, iterations: int) -> bytes:
    return hashlib.pbkdf2_hmac(
        "sha256",
        passphrase,
        salt + HMAC_SALT_LABEL,
        iterations,
        dklen=32,
    )


def _calculate_hmac(
    input_path: Path, passphrase: bytes, iterations: int = PBKDF2_ITERATIONS
) -> str:
    with input_path.open("rb") as stream:
        salt = _salt_and_rewind(stream)
        key = _derive_hmac_key(passphrase, salt, iterations)
        stream.seek(0)
        digest = hmac.new(key, digestmod=hashlib.sha256)
        for chunk in iter(lambda: stream.read(CHUNK_SIZE), b""):
            digest.update(chunk)
    return digest.hexdigest()


def create_hmac(
    input_path: Path,
    hmac_path: Path,
    passphrase: bytes,
    iterations: int = PBKDF2_ITERATIONS,
) -> str:
    if not input_path.is_file():
        raise BackupIntegrityError("Encrypted backup file does not exist.")
    digest = _calculate_hmac(input_path, passphrase, iterations)
    hmac_path.write_text(digest + "\n", encoding="ascii")
    return digest


def verify_hmac(
    input_path: Path,
    hmac_path: Path,
    passphrase: bytes,
    iterations: int = PBKDF2_ITERATIONS,
) -> None:
    if not input_path.is_file() or not hmac_path.is_file():
        raise BackupIntegrityError("Encrypted backup or HMAC sidecar is missing.")
    expected = hmac_path.read_text(encoding="ascii").strip().lower()
    if not re.fullmatch(r"[0-9a-f]{64}", expected):
        raise BackupIntegrityError("HMAC sidecar must contain one SHA-256 hex digest.")
    actual = _calculate_hmac(input_path, passphrase, iterations)
    if not hmac.compare_digest(actual, expected):
        raise BackupIntegrityError(
            "HMAC verification failed. Do not decrypt or restore this backup."
        )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Create or verify an HMAC-SHA256 tag for a Dashpie backup."
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    create_parser = subparsers.add_parser("create", help="Create an HMAC sidecar.")
    create_parser.add_argument("--input", required=True, type=Path)
    create_parser.add_argument("--hmac-file", required=True, type=Path)

    verify_parser = subparsers.add_parser(
        "verify", help="Verify the HMAC sidecar before decrypting."
    )
    verify_parser.add_argument("--input", required=True, type=Path)
    verify_parser.add_argument("--hmac-file", required=True, type=Path)

    args = parser.parse_args()
    try:
        passphrase = _passphrase()
        if args.command == "create":
            digest = create_hmac(args.input, args.hmac_file, passphrase)
            print(f"HMAC-SHA256 created: {args.hmac_file.name} ({digest})")
        else:
            verify_hmac(args.input, args.hmac_file, passphrase)
            print("HMAC-SHA256 verified. The encrypted backup may now be decrypted.")
        return 0
    except (BackupIntegrityError, OSError) as exc:
        print(f"Backup integrity error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

from __future__ import annotations

import secrets
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backup_integrity import (  # noqa: E402
    BackupIntegrityError,
    create_hmac,
    verify_hmac,
)


class BackupIntegrityTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)
        self.ciphertext = self.root / "backup.tar.gz.enc"
        self.mac_file = self.root / "backup.tar.gz.enc.hmac"
        self.passphrase = b"test-only-passphrase"
        self.ciphertext.write_bytes(
            b"Salted__" + secrets.token_bytes(8) + secrets.token_bytes(128)
        )

    def tearDown(self) -> None:
        self.temp_dir.cleanup()

    def test_create_and_verify_hmac(self) -> None:
        created = create_hmac(
            self.ciphertext, self.mac_file, self.passphrase, iterations=1_000
        )
        self.assertEqual(len(created), 64)
        verify_hmac(
            self.ciphertext, self.mac_file, self.passphrase, iterations=1_000
        )

    def test_tampered_ciphertext_is_rejected(self) -> None:
        create_hmac(
            self.ciphertext, self.mac_file, self.passphrase, iterations=1_000
        )
        data = bytearray(self.ciphertext.read_bytes())
        data[-1] ^= 0x01
        self.ciphertext.write_bytes(data)
        with self.assertRaisesRegex(BackupIntegrityError, "HMAC verification failed"):
            verify_hmac(
                self.ciphertext, self.mac_file, self.passphrase, iterations=1_000
            )

    def test_wrong_passphrase_is_rejected(self) -> None:
        create_hmac(
            self.ciphertext, self.mac_file, self.passphrase, iterations=1_000
        )
        with self.assertRaisesRegex(BackupIntegrityError, "HMAC verification failed"):
            verify_hmac(
                self.ciphertext,
                self.mac_file,
                b"wrong-passphrase",
                iterations=1_000,
            )

    def test_non_openssl_file_is_rejected(self) -> None:
        self.ciphertext.write_bytes(b"not an openssl encrypted file")
        with self.assertRaisesRegex(
            BackupIntegrityError, "not an OpenSSL salted encryption file"
        ):
            create_hmac(
                self.ciphertext, self.mac_file, self.passphrase, iterations=1_000
            )


if __name__ == "__main__":
    unittest.main()

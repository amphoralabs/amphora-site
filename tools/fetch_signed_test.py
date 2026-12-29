import hashlib
import io
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import fetch_signed as fs


class Test(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)

    def file(self, name, content):
        path = Path(self.dir.name) / name
        path.write_bytes(content)
        return path

    def test_only_data_formats(self):
        header = (2).to_bytes(8, "little") + b"{}"
        fs.check(self.file("model.safetensors", header))
        fs.check(self.file("config.json", b'{"a": 1}'))
        fs.check(self.file("LICENSE", b"text"))
        for name, content in [("m.py", b""), ("m.bin", b""), ("m.pt", b""), ("model.safetensors", b"PK\3\4" + b"\0" * 20),
                              ("config.json", b'{"a": [{"auto_map": {}}]}')]:
            with self.assertRaises(ValueError, msg=name):
                fs.check(self.file(name, content))

    def test_download_needs_the_listed_hash(self):
        data = b"weights"
        git = hashlib.sha1(b"blob 7\0" + data).hexdigest()
        good = [{"size": 7, "oid": git}, {"size": 7, "oid": "pointer", "lfs": {"oid": hashlib.sha256(data).hexdigest()}}]
        for entry in good:
            with mock.patch.object(fs, "get", return_value=io.BytesIO(data)):
                fs.download("u", Path(self.dir.name) / "f", entry)
            for changed in (b"Weights", b"weight", b"weights!"):
                with mock.patch.object(fs, "get", return_value=io.BytesIO(changed)), self.assertRaises(ValueError):
                    fs.download("u", Path(self.dir.name) / "f", entry)


if __name__ == "__main__":
    unittest.main()

"""Check that every field in the scripts' GAQL queries exists on GoogleAdsRow.

Runs offline. Skipped if the google-ads library isn't installed.
It catches typos and fields renamed between API versions; it can't check that a
field is allowed with a given FROM resource (only the API can).
"""
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent

try:
    from google.ads.googleads.client import GoogleAdsClient
    import google.auth.credentials

    class _NoCreds(google.auth.credentials.Credentials):
        def refresh(self, request):
            pass

    CLIENT = GoogleAdsClient(credentials=_NoCreds(), developer_token="x", use_proto_plus=True)
except Exception:  # noqa: BLE001
    CLIENT = None


def queries():
    for p in sorted((ROOT / "scripts").glob("*.py")):
        text = p.read_text(encoding="utf-8")
        for m in re.finditer(r"SELECT\s+(.*?)\s+FROM\s+(\w+)", text, flags=re.S):
            yield p.name, [f.strip() for f in m.group(1).split(",")], m.group(2)


@unittest.skipIf(CLIENT is None, "google-ads not installed")
class GaqlFields(unittest.TestCase):
    def test_fields_exist(self):
        row_type = CLIENT.get_type("GoogleAdsRow")
        checked = 0
        for script, fields, resource in queries():
            for f in fields:
                obj = row_type
                for part in f.split("."):
                    self.assertTrue(hasattr(obj, part), f"{script}: '{f}' has no '{part}'")
                    obj = getattr(obj, part)
                checked += 1
            resource_attr = re.sub(r"_(\w)", lambda m: "_" + m.group(1), resource)
            self.assertTrue(hasattr(row_type, resource_attr), f"{script}: FROM {resource} isn't a row resource")
        self.assertGreater(checked, 20)

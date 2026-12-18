"""Build a GoogleAdsClient from .env settings.

Two ways to sign in:
  ADSKIT_AUTH=adc      Application Default Credentials from `gcloud auth application-default login`
                       (the default; see docs/setup.md for the --client-id-file step)
  ADSKIT_AUTH=oauth    A refresh token with your own OAuth client ID and secret
"""
from .env import digits, load_dotenv, setting

ADWORDS_SCOPE = "https://www.googleapis.com/auth/adwords"


def get_client():
    load_dotenv()
    from google.ads.googleads.client import GoogleAdsClient   # imported here so tests don't need it

    developer_token = setting("GOOGLE_ADS_DEVELOPER_TOKEN")
    login_customer_id = digits(setting("GOOGLE_ADS_LOGIN_CUSTOMER_ID", required=False)) or None
    auth = setting("ADSKIT_AUTH", required=False, default="adc").lower()

    if auth == "adc":
        import google.auth
        try:
            credentials, _ = google.auth.default(scopes=[ADWORDS_SCOPE])
        except google.auth.exceptions.DefaultCredentialsError as e:
            raise SystemExit(f"No Application Default Credentials found ({e}). See docs/setup.md, step 4.")
        return GoogleAdsClient(credentials=credentials, developer_token=developer_token,
                               login_customer_id=login_customer_id, use_proto_plus=True)

    if auth == "oauth":
        return GoogleAdsClient.load_from_dict({
            "developer_token": developer_token,
            "client_id": setting("GOOGLE_ADS_CLIENT_ID"),
            "client_secret": setting("GOOGLE_ADS_CLIENT_SECRET"),
            "refresh_token": setting("GOOGLE_ADS_REFRESH_TOKEN"),
            "login_customer_id": login_customer_id,
            "use_proto_plus": True,
        })

    raise SystemExit(f"ADSKIT_AUTH must be 'adc' or 'oauth', not '{auth}'")


def customer_id(arg=None):
    """The account to query: --customer-id if given, else GOOGLE_ADS_CUSTOMER_ID from .env."""
    load_dotenv()
    cid = digits(arg or setting("GOOGLE_ADS_CUSTOMER_ID"))
    if len(cid) != 10:
        raise SystemExit(f"Customer ID should be 10 digits, got '{cid}'")
    return cid

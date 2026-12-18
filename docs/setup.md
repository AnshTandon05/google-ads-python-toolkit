# Setup

About 30 minutes the first time. Most of it is Google Cloud and Google Ads settings you only do once.

## 1. Python 3.12

Use Python **3.12**. The newest Python release often runs ahead of the libraries the Ads client needs (gRPC and protobuf wheels), and install fails or crashes in confusing ways. 3.12 works.

```bash
# Windows: use the launcher so you get 3.12 even if a newer Python is installed
py -3.12 -m venv .venv
.venv\Scripts\activate

# macOS / Linux
python3.12 -m venv .venv
source .venv/bin/activate

pip install -r requirements.txt
```

## 2. A developer token

In Google Ads, open the manager (MCC) account, then **Admin > API Center**. Apply for a token. A new token starts with limited access (test accounts only, or a small daily quota, depending on when you apply). If calls to your real account are refused, apply for Basic access from the same page. Reporting on your own accounts is a standard use case.

## 3. A Google Cloud project with the Google Ads API

1. In the [Cloud Console](https://console.cloud.google.com), create a project (or use one you have).
2. **APIs & Services > Library**: enable **Google Ads API**.
3. **APIs & Services > OAuth consent screen**: set it up as **External** (or Internal on Workspace), add yourself as a test user.
4. On the consent screen's scopes (often under **Data access**), **add the scope `https://www.googleapis.com/auth/adwords` by hand**. It isn't in the default list, and without it every call fails with `ACCESS_TOKEN_SCOPE_INSUFFICIENT`.
5. **APIs & Services > Credentials > Create credentials > OAuth client ID**, type **Desktop app**. Download the JSON and save it outside this repo, e.g. `~/.config/adskit/client_secret.json`.

## 4. Sign in with Application Default Credentials

Install the [gcloud CLI](https://cloud.google.com/sdk/docs/install), then:

```bash
gcloud auth application-default login \
  --client-id-file=/path/to/client_secret.json \
  --scopes=https://www.googleapis.com/auth/adwords,https://www.googleapis.com/auth/cloud-platform
```

**Use `--client-id-file` with your own Desktop client.** gcloud's built-in client ID is blocked for the Ads scope, so a plain `gcloud auth application-default login --scopes=...adwords` fails with "This app is blocked" or an insufficient-scope error.

The command writes `application_default_credentials.json`:
- Windows: `%APPDATA%\gcloud\application_default_credentials.json`
- macOS / Linux: `~/.config/gcloud/application_default_credentials.json`

## 5. Make the credentials path permanent

Set `GOOGLE_APPLICATION_CREDENTIALS` once so every new terminal (and scheduled task) finds the file:

```powershell
# Windows (new terminals pick it up; restart open ones)
setx GOOGLE_APPLICATION_CREDENTIALS "%APPDATA%\gcloud\application_default_credentials.json"
```

```bash
# macOS / Linux: add to ~/.zshrc or ~/.bashrc
export GOOGLE_APPLICATION_CREDENTIALS="$HOME/.config/gcloud/application_default_credentials.json"
```

## 6. Fill in .env

```bash
cp .env.example .env
```

| Setting | What it is |
|---|---|
| `GOOGLE_ADS_DEVELOPER_TOKEN` | From step 2 |
| `GOOGLE_ADS_LOGIN_CUSTOMER_ID` | The manager (MCC) account ID, if you access the account through one. Leave empty otherwise |
| `GOOGLE_ADS_CUSTOMER_ID` | The ad account to report on. Dashes are fine |
| `ADSKIT_AUTH` | `adc` (default, steps 4-5) or `oauth` (refresh token, below) |

`.env` is in `.gitignore`. Never commit it.

## 7. Check it works

```bash
python scripts/account_snapshot.py
```

You should see your campaigns with 30 days of spend.

## Alternative: refresh token instead of ADC

Set `ADSKIT_AUTH=oauth` and fill in `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET` and `GOOGLE_ADS_REFRESH_TOKEN`. Generate the refresh token with the `generate_user_credentials.py` example in the official google-ads-python repo, using the same Desktop client and the Ads scope.

## Errors you'll probably meet

| Error | Cause and fix |
|---|---|
| `ACCESS_TOKEN_SCOPE_INSUFFICIENT` | The Ads scope is missing: add it to the consent screen (step 3.4) and log in again with `--scopes` (step 4) |
| "This app is blocked" during login | You used gcloud's default client. Use `--client-id-file` |
| `DEVELOPER_TOKEN_NOT_APPROVED` | The token's access level doesn't cover this account. Apply for Basic access |
| `USER_PERMISSION_DENIED` | Wrong `GOOGLE_ADS_LOGIN_CUSTOMER_ID`, or your Google user has no access to that account |
| `No Application Default Credentials found` | Step 4 not done, or `GOOGLE_APPLICATION_CREDENTIALS` points to a missing file |
| Install fails building grpcio | You're on a Python version without wheels yet. Use 3.12 |

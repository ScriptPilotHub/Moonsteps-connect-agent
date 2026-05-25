# MoonSteps Connect — Agent

The SMS engine that powers missed call recovery.

---

## What this does

1. Someone calls your business and you don't answer
2. This server gets a signal from Twilio
3. It texts the customer back immediately
4. It has a conversation, collects their details
5. It saves the lead and emails you

---

## Deploy to Railway in 5 steps

### Step 1 — Push this folder to GitHub

1. Go to github.com → click **+** → **New repository**
2. Name it `moonsteps-agent`, set to **Private**, click **Create**
3. Open Terminal (Mac) or Command Prompt (Windows) in this folder and run:

```
git init
git add .
git commit -m "first commit"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/moonsteps-agent.git
git push -u origin main
```

### Step 2 — Create a Railway project

1. Go to **railway.app** → Login with GitHub
2. Click **New Project** → **Deploy from GitHub repo**
3. Select **moonsteps-agent**

### Step 3 — Add environment variables

In Railway: click your service → **Variables** tab → **Raw Editor** → paste and fill in:

```
NODE_ENV=production
PORT=3001
ANTHROPIC_API_KEY=
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_WEBHOOK_BASE_URL=
RESEND_API_KEY=
RESEND_FROM=notifications@moonstepsconnect.com
APP_URL=
CRON_SECRET=any-long-random-string
```

Click **Save**.

### Step 4 — Get your URL

Railway → your service → **Settings** → **Networking** → **Generate Domain**

Copy the URL. It looks like: `https://moonsteps-agent-production.up.railway.app`

Add it back as `TWILIO_WEBHOOK_BASE_URL` in your variables.

### Step 5 — Confirm it works

Visit: `https://your-railway-url.up.railway.app/health`

You should see: `{"status":"ok"}`

That's it. Paste the Railway URL into Lovable as `VITE_AGENT_URL`.

---

## Set up Twilio webhooks

In twilio.com → Phone Numbers → your number:
- **Voice webhook:** `https://your-url.up.railway.app/api/webhooks/twilio/missed-call`
- **SMS webhook:** `https://your-url.up.railway.app/api/webhooks/twilio/sms-inbound`

---

## Set up the follow-up cron

Railway → your project → **New Service** → **Cron Job**
- Schedule: `*/15 * * * *`
- Command: `curl -s -H "Authorization: Bearer YOUR-CRON-SECRET" https://your-url.up.railway.app/cron/follow-up`

---

## Where to find your keys

| Key | Where to get it |
|-----|----------------|
| ANTHROPIC_API_KEY | console.anthropic.com → API Keys |
| SUPABASE_URL | Supabase dashboard → Settings → API |
| SUPABASE_SERVICE_ROLE_KEY | Supabase dashboard → Settings → API (service_role) |
| TWILIO_ACCOUNT_SID | console.twilio.com → Dashboard |
| TWILIO_AUTH_TOKEN | console.twilio.com → Dashboard |
| RESEND_API_KEY | resend.com → API Keys |
| CRON_SECRET | Make up any long random string |

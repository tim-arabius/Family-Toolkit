# Install your own Toolbox

<walkthrough-tutorial-duration duration="15"></walkthrough-tutorial-duration>

This puts your own private copy of Toolbox on Google's Firebase. Only the people you add can sign in.

You need:

- a Google account (Gmail is fine);
- a credit or debit card for Google Cloud billing. A household's use stays inside the free allowance, so expect $0 to a few cents a month.

Click **Start** to begin.

## Run the installer

Click the button to copy the command into the terminal below, then press **Enter**:

```bash
./install
```

It asks a few questions. Each one has a suggested answer in [brackets]; press **Enter** to use it. If Cloud Shell asks to **Authorize**, click it.

You'll do two things in a browser tab when it asks:

1. **Billing.** If you've never used Google Cloud, it gives you a link to add a card.
2. **Google sign-in.** It gives you a link to the Firebase console. Turn on **Google**, pick your email, and click **Save**.

Leave this tab open while it publishes. That takes 5–10 minutes the first time.

## Done

The installer finishes by showing your Toolbox's address, like `https://our-toolbox-ab12.web.app`.

- Sign in with the email you gave it. You're the admin.
- Add family or friends in **Settings → People**, then send them the link.
- Add it to your phone's home screen. On Android, Chrome offers it. On iPhone, use **Share → Add to Home Screen**.

If anything stops part way, run `./install` again. It skips what's already done.

To get a newer version later, open Cloud Shell again and run:

```bash
cd ~/cloudshell_open/family-toolkit && ./install update
```

<walkthrough-conclusion-trophy></walkthrough-conclusion-trophy>

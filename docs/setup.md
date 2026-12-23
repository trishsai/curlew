# Setup: from nothing to a first real answer

**What is proven and what is not.** Everything below marked *simulated* runs today in a browser and is covered by tests. Nothing has been run on Ray-Ban Display or a Neural Band. Record what really happens in [hardware validation](hardware-validation.md).

You can stop after step 1 and still use Curlew on a phone or computer with simulated replies, free.

## 1. Try it without hardware

Open https://curlew-ask.vercel.app, write a question, **Send**, **Read aloud**. The reply is canned and says so. No account, no key.

## 2. Choose who answers

| Choice | Cost | Where it runs |
| --- | --- | --- |
| Simulated | Free | Anywhere. Not AI |
| Ollama | Free | The app on your computer |
| ChatGPT plan (preview) | Your Plus or Pro limits | The app on your computer only |
| Claude API or OpenAI API | **Billed per use** by the provider | Your computer, or your hosted link |

A claude.ai or ChatGPT subscription is **not** an API key. Claude subscriptions cannot be used by other apps. Set a spending limit with your provider before adding a key.

## 3a. Your hosted link (the simplest way to reach the glasses)

The app at `curlew-ask.vercel.app` includes a small private service for one owner: pairing, asking, and passing an answer to your phone. It stays off until the owner sets a password. Deploying your own copy is described in [deployment](deployment.md#the-hosted-link).

To use a real provider, add your key to the hosting project, never to a page or to Git. The command asks for the value:

```sh
vercel env add ANTHROPIC_API_KEY production   # or OPENAI_API_KEY
vercel redeploy https://curlew-ask.vercel.app # the key applies from the next deployment
```

Without a key, paired devices still work with simulated replies, which is the right way to test the glasses first.

## 3b. Or your computer (keeps keys at home)

```sh
git clone https://github.com/trishsai/curlew && cd curlew/app
CURLEW_RELAY=1 CURLEW_PUBLIC_URL=https://your-tunnel.example npm start
```

You supply the HTTPS tunnel. Keys come from the macOS Keychain or your environment ([app setup](../app/README.md)). Only `/api/pair`, asking and listening are reachable through the tunnel; key management stays on the computer. It has not been tried with real glasses.

## 4. Pair your phone

1. On the phone, open the app and go to **Device**.
2. Hosted link: under **Your glasses and other devices**, sign in with your owner password, then **Pair this device**.
3. Computer: create a code in Device on the computer, then enter it on the phone.
4. Press **Listen**, then **Start listening**. You should hear “Listening.” If you hear nothing, fix audio (step 6) before going on.

A code works once and lasts five minutes. A pairing lasts 30 days. Remove any device with **Revoke**.

## 5. Set up the glasses

Needed: Meta Ray-Ban Display on software v125 or later, the Meta AI app v272 or later, and (for handwriting) a Meta Neural Band paired to the glasses in that app.

1. **Meta developer access.** Create a developer account at [wearables.developer.meta.com](https://wearables.developer.meta.com/) and complete verification (business or identity). Since 9 December 2026 this is required, along with a test account, before Developer Mode. Follow Meta's [current steps](https://wearables.developer.meta.com/docs/develop/webapps); allow time for review.
2. **Developer Mode.** In the Meta AI app, open **Settings › App Info** and tap the version number five times.
3. **Add Curlew.** **App Settings › Apps › Web Apps › Connect Web App**, and enter `https://curlew-ask.vercel.app/glasses.html` (or your own address).
4. **Open it** from the glasses app grid, at the bottom of the list. It should show a readiness line.
5. **Connect it.** Select **Connect AI**. On the phone, **Device › Create pairing code**. Enter the eight digits on the glasses and pair.

Opening Curlew with a gesture, a double tap, a custom buzz on the band, or running in the background are **not** documented by Meta and are not built. The app grid and the on-screen readiness line are the supported way.

## 6. Audio

There are two separate outputs. Neither is verified on hardware.

**On the glasses.** Meta documents read-aloud through the glasses' own speaker with one voice. Whether headphones paired to the glasses work is not documented.

**On the phone.** A paired, listening phone speaks the answer through **whatever the phone is currently using**: AirPods, a car, or its speaker. Choose it in Control Centre (iPhone) or the volume panel (Android). Curlew cannot choose it for you, and the glasses cannot route sound to your AirPods.

On a Mac or Windows PC the browser uses the system's default output.

- Keep the phone unlocked with Listen open. Phones stop web pages that are in the background or locked.
- A browser may refuse to speak until you tap. **Start listening** and **Play test sound** are that tap; if an answer says it was blocked, press **Play**.
- If headphones disconnect, Curlew stops rather than switching to the speaker on its own. Press **Play** to hear it.
- If the device has no speech support, the answer stays on screen.
- Listening stops after ten idle minutes to save the hosting allowance.

## 7. The first real question

1. Phone on **Listen**, AirPods in, test sound heard.
2. Glasses: open Curlew and wait for **Ready**.
3. Select the text field, handwrite a short question, commit.
4. Read the review screen. Fix a wrong word, then **Send**.
5. The answer appears on the lens, plays on the glasses if voice is on, and plays on the listening phone.

Turn **Voice off** on the glasses if you only want the phone to speak.

## When something fails

| You see | Do |
| --- | --- |
| Not ready. … is not set up | Add that provider's key, or choose Simulated |
| That code is not right / no pairing code is active | Create a new code; five wrong tries lock pairing until you do |
| Check the device clock | Set the device to automatic time; requests older than two minutes are refused |
| Too many questions | Wait a minute; the hosted link also caps each day and month |
| This device is not paired | It was revoked or expired. Pair again |
| Cannot reach Curlew | Check Wi-Fi or tether, then **Try again**. Your question is kept |
| Speech was blocked | Press **Play** |

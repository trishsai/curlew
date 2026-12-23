# Audio first wearable plan

## Target experience

1. Pair the Neural Band with compatible Ray-Ban Display glasses in the Meta AI app.
2. Open Curlew from the glasses app launcher. Activate the system text composer and write with a finger. Review the committed text and explicitly send it.
3. Curlew sends the question to the selected provider through an authenticated service and returns a short answer.
4. Request speech on the glasses. Test the available audio output on the actual device. For phone playback, use a paired phone client and select AirPods in the phone's system audio controls.

A double tap to launch Curlew, custom band vibration, direct band pairing to a phone browser and automatic glasses to AirPods routing are unverified. Start with the documented launcher and visible feedback. Do not promise these features until tested.

## Current implementation

The app has a simulator, a glasses view, text input adapter, speech synthesis controls, provider adapters and a development pairing relay. Hardware behavior and audio output have not been verified on the actual glasses or band. The relay is a development tool. A public deployment needs authenticated sessions, durable isolated storage, quotas, secret management and a privacy review. The current hosted preview is not a production wearable service.

## Audio and future displays

Use the operating system's default audio route for phone playback. Browser selection of a specific output is limited by browser support and permissions. Speech on glasses and speech on a phone are separate output paths. Test with AirPods paired to the phone and separately with any supported glasses audio route.

Keep a display output interface that accepts short text and optional paging. Future LCD glasses can be supported through a documented vendor SDK or web runtime after checking device support. Keep audio as the first release and record each display integration as planned until verified.

## Hardware validation

Record device models, software versions, pairing steps, gesture events, text accuracy, time from send to speech, audio destination, network failures and reconnect behavior. Check whether an activation gesture or haptic API is actually exposed. Never collect raw muscle data for this flow. See [hardware validation](hardware-validation.md) and [platform plan](platform-plan.md).

## Sources

- [Meta Web Apps toolkit](https://github.com/meta/meta-wearables-webapp)
- [Meta Web Apps input](https://wearables.developer.meta.com/docs/develop/webapps/build/input-and-navigation)
- [Meta text to speech](https://wearables.developer.meta.com/docs/develop/webapps/build/text-to-speech/)
- [Browser audio output API](https://developer.mozilla.org/en-US/docs/Web/API/Audio_Output_Devices_API)
- [ChatGPT plan access for open source](https://developers.openai.com/siwc/token-sharing-open-source)

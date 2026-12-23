# Security

Please avoid posting credentials, personal prompts or private device logs in public issues. For a vulnerability, use the repository's private vulnerability reporting feature if enabled. If it is unavailable, contact the repository maintainer privately before disclosing details.

The plain local server is for loopback use. Do not expose it to the internet.

Two paths are made to be reached remotely, both limited to paired devices: the relay (`CURLEW_RELAY=1`) and the hosted link for one owner. Their rules and limits are in [the architecture](docs/architecture.md#delivery-paths). Neither has had an independent security review, and neither is a multi-user service.

A paired device stores its own signing secret in the browser. Anyone holding that device can ask questions on your account until you revoke it.

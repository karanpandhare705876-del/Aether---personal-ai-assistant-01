# Aether Laptop Agent (PC / Mac / Linux)

Ye chhota local script aapke laptop ko Aether ke **Device Bridge** se securely connect karta hai. Isme koi hardcoded API key ya raw shell command execution nahi hai — sirf safe allowlisted actions (`open_url`, `open_app`, `prepare_message`, `clipboard_copy`, `browser_task`, `n8n_webhook`) chalte hain.

## Requirements
- Node.js 18+ installed ho

## 3-Step Setup
1. Aether app mein **Device Bridge** panel kholo aur **"Pair Laptop"** par click karke 8-character pairing code generate karo.
2. `aether-laptop-agent.mjs` file download karo (ya is folder se copy karo).
3. Terminal mein first-time pair command chalao:
   ```bash
   node aether-laptop-agent.mjs --server https://YOUR-AETHER-URL --pair XXXX-YYYY --name "My Laptop"
   ```
   (Token `~/.aether-laptop-agent.json` mein owner-only permission ke saath save ho jaata hai.)

Next time se sirf ye chalao:
```bash
node aether-laptop-agent.mjs
```

## Optional: Advance Automation (n8n / Playwright)
- **n8n Workflows:** Apne local ya cloud n8n webhook URL ko bridge command (`n8n_webhook`) ke through trigger karo (Gmail, Telegram, Sheets, GitHub, etc.).
- **Playwright / Browser-Use:** `browser_task` handler ke andar apna local Playwright script hook kar sakte ho taaki browser ke multi-step clicks/forms aapke apne logged-in profile mein chalein.

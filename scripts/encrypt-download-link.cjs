// Encrypts a OneDrive download link into public/download-link.json.
// The output file is safe to publish: without the password it cannot be
// decrypted back into the link. Run with: node scripts/encrypt-download-link.cjs

const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const readline = require('readline')

const OUT_FILE = path.resolve(__dirname, '..', 'public', 'download-link.json')
const ITERATIONS = 210000
const SALT_LENGTH = 16
const IV_LENGTH = 12
const KEY_LENGTH = 32 // 256-bit AES key

function ask(question, { mask = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout })

    if (!mask) {
      rl.question(question, (answer) => {
        rl.close()
        resolve(answer.trim())
      })
      return
    }

    // Minimal masking so the password isn't echoed in plain text.
    const output = process.stdout
    let value = ''
    output.write(question)

    process.stdin.setRawMode(true)
    process.stdin.resume()
    process.stdin.setEncoding('utf8')

    const onData = (char) => {
      if (char === '\u0003') {
        process.stdin.setRawMode(false)
        process.stdin.pause()
        process.exit(1)
      } else if (char === '\r' || char === '\n') {
        process.stdin.setRawMode(false)
        process.stdin.removeListener('data', onData)
        process.stdin.pause()
        output.write('\n')
        rl.close()
        resolve(value)
      } else if (char === '\u007f') {
        value = value.slice(0, -1)
      } else {
        value += char
      }
    }

    process.stdin.on('data', onData)
  })
}

function deriveKey(password, salt) {
  return crypto.pbkdf2Sync(password, salt, ITERATIONS, KEY_LENGTH, 'sha256')
}

function encryptLink(link, password) {
  const salt = crypto.randomBytes(SALT_LENGTH)
  const iv = crypto.randomBytes(IV_LENGTH)
  const key = deriveKey(password, salt)

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(link, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()

  // Web Crypto expects the auth tag appended to the ciphertext.
  const combined = Buffer.concat([encrypted, authTag])

  return {
    v: 1,
    iterations: ITERATIONS,
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    ciphertext: combined.toString('base64'),
  }
}

async function main() {
  console.log('Verschluesselt einen OneDrive-Link fuer die App.')
  console.log('Die erzeugte Datei ist auf GitHub oeffentlich, aber ohne Passwort nicht lesbar.\n')

  const link = await ask('OneDrive-Link: ')
  if (!link) {
    console.error('Kein Link eingegeben, Abbruch.')
    process.exit(1)
  }

  const password = await ask('App-Passwort fuer diesen Link: ', { mask: true })
  if (!password) {
    console.error('Kein Passwort eingegeben, Abbruch.')
    process.exit(1)
  }

  const confirmPassword = await ask('Passwort wiederholen: ', { mask: true })
  if (password !== confirmPassword) {
    console.error('Passwoerter stimmen nicht ueberein, Abbruch.')
    process.exit(1)
  }

  const payload = encryptLink(link, password)

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true })
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload, null, 2), 'utf8')

  console.log(`\nGeschrieben: ${OUT_FILE}`)
  console.log('Diese Datei kannst du bedenkenlos committen und pushen.')
}

main().catch((err) => {
  console.error('[fatal]', err)
  process.exit(1)
})

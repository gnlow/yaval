export interface RunOptions {
    args?: unknown[]
    timeoutMs?: number
    memoryMb?: number
    allow?: string[]
}

const decoder = new TextDecoder()

const MAX_OUTPUT = 1024 * 1024

const ALL_PERMS = ["read", "write", "net", "env", "run", "ffi", "sys"] as const

function toBase64Utf8(str: string): string {
    const bytes = new TextEncoder().encode(str)
    const chunkSize = 0x8000
    let binary = ""
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
    }
    return btoa(binary)
}

function truncate(s: string, max: number): string {
    if (s.length <= max) return s
    return s.slice(0, max) + `\n...[truncated ${s.length - max} chars]`
}

const basename = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() ?? p

export function redact(text: string): string {
    let out = text
    out = out.replace(
        /data:\S*?;base64,\S*?(?=:\d+:\d+|[\s)]|$)/g,
        "<script>",
    )
    out = out.replace(/file:\/\/[^\s:()]+/g, (m) => `<path>/${basename(m)}`)
    out = out.replace(
        /(?<!\S)\/(?:[^\s:()/]+\/)+[^\s:()/]+\.[A-Za-z0-9]+/g,
        (m) => `<path>/${basename(m)}`,
    )
    return out
}

export async function yarun(
    script: string,
    opts: RunOptions = {},
): Promise<string> {
    const { args = [], timeoutMs = 5000, memoryMb = 128, allow = [] } = opts

    const HARDEN = String.raw`
const Deno    = undefined
const process = undefined
const require = undefined
const Buffer  = undefined
const global  = undefined
for (const k of [
    "Deno","process","require","Buffer","module","exports",
    "Worker","SharedWorker","SharedArrayBuffer","WebAssembly",
    "navigator",
]) {
    try { delete globalThis[k] } catch {}
}
`
    const fullScript = HARDEN + "\n" + `globalThis.args = ${JSON.stringify(args)};\n` + script

    const moduleUrl = "data:text/typescript;base64," + toBase64Utf8(fullScript)

    const allowedNames = new Set(allow.map((p) => p.split(/[=:]/)[0]))
    const allowFlags = allow.map((p) => `--allow-${p}`)
    const denyFlags = ALL_PERMS
        .filter((p) => !allowedNames.has(p))
        .map((p) => `--deny-${p}`)

    const child = new Deno.Command(Deno.execPath(), {
        args: [
            "run",
            ...allowFlags,
            ...denyFlags,
            "--no-prompt",
            "--allow-import=none",
            `--v8-flags=--max-old-space-size=${memoryMb}`,
            moduleUrl,
        ],
        stdin: "null",
        stdout: "piped",
        stderr: "piped",
        env: {},
    }).spawn()

    let timedOut = false
    const timer = setTimeout(() => {
        timedOut = true
        try { child.kill("SIGKILL") } catch { }
    }, timeoutMs)

    try {
        const { code: exitCode, stdout, stderr } = await child.output()

        if (exitCode !== 0) {
            const detail = redact(decoder.decode(stderr)).slice(0, 4000)
            const reason = timedOut
                ? `script timed out after ${timeoutMs}ms`
                : `script exited with ${exitCode}`
            return `${reason}: ${detail}`
        }

        return truncate(decoder.decode(stdout), MAX_OUTPUT)
    } finally {
        clearTimeout(timer)
    }
}

const YAVAL_SENTINEL = "__YAVAL_RESULT__"

export async function yaval(
    code: string,
    opts: RunOptions = {},
): Promise<unknown> {
    const sentinel = `${YAVAL_SENTINEL}${crypto.randomUUID()}__`

    const wrapper = `
const __yavalValue = await (${code});
console.log(${JSON.stringify(sentinel)} + JSON.stringify({ v: __yavalValue }));
`

    const stdout = await yarun(wrapper, opts)

    const line = stdout
        .split("\n")
        .reverse()
        .find((l) => l.startsWith(sentinel))

    if (line === undefined) {
        const detail = stdout.trim().slice(0, 2000)
        throw new Error(
            `yaval: failed to locate result in script output${detail ? `\n${detail}` : ""}`,
        )
    }

    return JSON.parse(line.slice(sentinel.length)).v
}

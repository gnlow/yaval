export interface RunOptions {
    args?: unknown[]
    timeoutMs?: number
    memoryMb?: number
    allow?: string[]
}

const decoder = new TextDecoder()

function toBase64Utf8(str: string): string {
    const bytes = new TextEncoder().encode(str)
    const chunkSize = 0x8000
    let binary = ""
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
    }
    return btoa(binary)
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
for (const k of ["Deno","process","require","Buffer","module","exports"]) {
    try { delete globalThis[k] } catch {}
}
`
    const fullScript = HARDEN + "\n" + `globalThis.args = ${JSON.stringify(args)};\n` + script
    
    const moduleUrl = "data:text/typescript;base64," + toBase64Utf8(fullScript)
    const allowFlags = allow.map((p) => `--allow-${p}`)

    const child = new Deno.Command(Deno.execPath(), {
        args: [
            "run",
            ...allowFlags,
            "--no-prompt",
            `--v8-flags=--max-old-space-size=${memoryMb}`,
            moduleUrl,
        ],
        stdin: "null",
        stdout: "piped",
        stderr: "piped",
        env: {},
    }).spawn()

    const timer = setTimeout(() => {
        try { child.kill("SIGKILL") } catch { }
    }, timeoutMs)

    try {
        const { code: exitCode, stdout, stderr } = await child.output()

        if (exitCode !== 0) {
            throw new Error(
                `script exited with ${exitCode}: ${decoder.decode(stderr)}`,
            )
        }

        return decoder.decode(stdout)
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
        throw new Error("yaval: failed to locate result in script output")
    }

    return JSON.parse(line.slice(sentinel.length)).v
}

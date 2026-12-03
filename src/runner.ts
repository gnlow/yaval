const [codeB64, argsJson = "[]"] = Deno.args

const code = atob(codeB64)
const args = JSON.parse(argsJson)

try {
    const fn = new Function("__args", `"use strict";\nreturn (${code});`)
    const result = fn(args)
    console.log(JSON.stringify({ ok: true, result }))
} catch (err) {
    console.log(
        JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : String(err),
            name: err instanceof Error ? err.name : "Error",
        }),
    )
}

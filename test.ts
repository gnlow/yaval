import { yarun, yaval } from "./mod.ts"

console.log(await yaval(`3+4`))

console.log(await yarun(`
    const a = "안녕 world"
    type A = 1
    console.log(a)
    console.log(Deno)
`))

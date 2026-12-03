import { yarun, yaval } from "./mod.ts"

console.log(await yaval(`3+4`))

console.log(await yarun(`
    const a = "hi"
    console.log(a)
`))

import { yarun, yaval } from "./mod.ts"

console.log(await yaval(`3+4`))

console.log(await yarun(`
    const a = "안녕 world"
    type A = 1
    console.log(a)
    console.log(Deno)
`))

console.log(await yarun(`
    import { say } from "https://esm.sh/cowsay"
    console.log(say({ text: "hello" }))
`))

console.log("hii")

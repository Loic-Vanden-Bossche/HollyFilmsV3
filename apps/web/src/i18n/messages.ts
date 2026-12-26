import en from './en.ts'
import zh from './zh-Hans.ts'
import { registerLocaleDictionaries } from './messages-runtime.ts'

registerLocaleDictionaries(en, zh)

export * from './messages-runtime.ts'

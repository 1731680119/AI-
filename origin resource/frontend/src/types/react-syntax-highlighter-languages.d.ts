// react-syntax-highlighter 的单个语言模块没有自带类型声明，统一声明为任意函数，
// 交给 registerLanguage(name, func: any) 消费。
declare module 'react-syntax-highlighter/dist/esm/languages/prism/*' {
  const language: unknown
  export default language
}
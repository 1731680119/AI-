/**
 * 代码高亮的统一入口。
 *
 * 原来 Markdown.tsx 和 ArtifactPanel.tsx 都 `import { Prism } from
 * 'react-syntax-highlighter'`——那是全量构建，把 Prism 的约 290 种语言全打进
 * 首屏 bundle（数百 KB）。这里改用 PrismLight，只注册聊天里真正常用的语言，
 * 未注册的语言会退化成纯文本（不影响阅读），首屏体积因此大幅下降。
 *
 * 两个组件共用这一份注册，避免各注册一遍、也保证高亮行为一致。
 */
import { PrismLight as SyntaxHighlighter } from 'react-syntax-highlighter'
import { oneLight, oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism'

import clike from 'react-syntax-highlighter/dist/esm/languages/prism/clike'
import markup from 'react-syntax-highlighter/dist/esm/languages/prism/markup'
import css from 'react-syntax-highlighter/dist/esm/languages/prism/css'
import javascript from 'react-syntax-highlighter/dist/esm/languages/prism/javascript'
import jsx from 'react-syntax-highlighter/dist/esm/languages/prism/jsx'
import typescript from 'react-syntax-highlighter/dist/esm/languages/prism/typescript'
import tsx from 'react-syntax-highlighter/dist/esm/languages/prism/tsx'
import c from 'react-syntax-highlighter/dist/esm/languages/prism/c'
import cpp from 'react-syntax-highlighter/dist/esm/languages/prism/cpp'
import python from 'react-syntax-highlighter/dist/esm/languages/prism/python'
import json from 'react-syntax-highlighter/dist/esm/languages/prism/json'
import bash from 'react-syntax-highlighter/dist/esm/languages/prism/bash'
import sql from 'react-syntax-highlighter/dist/esm/languages/prism/sql'
import java from 'react-syntax-highlighter/dist/esm/languages/prism/java'
import go from 'react-syntax-highlighter/dist/esm/languages/prism/go'
import rust from 'react-syntax-highlighter/dist/esm/languages/prism/rust'
import markdown from 'react-syntax-highlighter/dist/esm/languages/prism/markdown'
import yaml from 'react-syntax-highlighter/dist/esm/languages/prism/yaml'
import php from 'react-syntax-highlighter/dist/esm/languages/prism/php'
import ruby from 'react-syntax-highlighter/dist/esm/languages/prism/ruby'
import kotlin from 'react-syntax-highlighter/dist/esm/languages/prism/kotlin'
import swift from 'react-syntax-highlighter/dist/esm/languages/prism/swift'
import csharp from 'react-syntax-highlighter/dist/esm/languages/prism/csharp'
import dart from 'react-syntax-highlighter/dist/esm/languages/prism/dart'
import lua from 'react-syntax-highlighter/dist/esm/languages/prism/lua'
import r from 'react-syntax-highlighter/dist/esm/languages/prism/r'
import scala from 'react-syntax-highlighter/dist/esm/languages/prism/scala'
import groovy from 'react-syntax-highlighter/dist/esm/languages/prism/groovy'
import perl from 'react-syntax-highlighter/dist/esm/languages/prism/perl'
import powershell from 'react-syntax-highlighter/dist/esm/languages/prism/powershell'
import docker from 'react-syntax-highlighter/dist/esm/languages/prism/docker'
import graphql from 'react-syntax-highlighter/dist/esm/languages/prism/graphql'
import protobuf from 'react-syntax-highlighter/dist/esm/languages/prism/protobuf'
import ini from 'react-syntax-highlighter/dist/esm/languages/prism/ini'
import toml from 'react-syntax-highlighter/dist/esm/languages/prism/toml'
import diff from 'react-syntax-highlighter/dist/esm/languages/prism/diff'
import makefile from 'react-syntax-highlighter/dist/esm/languages/prism/makefile'
import matlab from 'react-syntax-highlighter/dist/esm/languages/prism/matlab'
import batch from 'react-syntax-highlighter/dist/esm/languages/prism/batch'
import regex from 'react-syntax-highlighter/dist/esm/languages/prism/regex'

// 注册顺序照顾依赖关系：clike/markup/css/javascript/c 这些基础语言先注册，
// jsx/tsx/cpp/csharp 等依赖它们的语言后注册。
const ordered: Array<[string, unknown]> = [
  ['clike', clike], ['markup', markup], ['css', css], ['javascript', javascript],
  ['jsx', jsx], ['typescript', typescript], ['tsx', tsx], ['c', c], ['cpp', cpp],
  ['python', python], ['json', json], ['bash', bash], ['sql', sql], ['java', java],
  ['go', go], ['rust', rust], ['markdown', markdown], ['yaml', yaml], ['php', php],
  ['ruby', ruby], ['kotlin', kotlin], ['swift', swift], ['csharp', csharp],
  ['dart', dart], ['lua', lua], ['r', r], ['scala', scala], ['groovy', groovy],
  ['perl', perl], ['powershell', powershell], ['docker', docker], ['graphql', graphql],
  ['protobuf', protobuf], ['ini', ini], ['toml', toml], ['diff', diff],
  ['makefile', makefile], ['matlab', matlab], ['batch', batch], ['regex', regex],
]
for (const [name, def] of ordered) {
  SyntaxHighlighter.registerLanguage(name, def)
}

// 模型常用别名 → 已注册语言。PrismLight 不像全量 Prism 那样自动解析别名，
// 不手动注册的话 `js`/`py`/`html` 这类标签会落到纯文本。
const aliases: Record<string, string> = {
  html: 'markup', xml: 'markup', svg: 'markup', vue: 'markup',
  js: 'javascript', ts: 'typescript', py: 'python',
  sh: 'bash', shell: 'bash', zsh: 'bash',
  yml: 'yaml', cs: 'csharp', 'c++': 'cpp', golang: 'go', rs: 'rust',
  rb: 'ruby', kt: 'kotlin', dockerfile: 'docker', md: 'markdown',
  'c#': 'csharp', objc: 'clike',
}
const byName = new Map(ordered)
for (const [alias, target] of Object.entries(aliases)) {
  const def = byName.get(target)
  if (def) SyntaxHighlighter.registerLanguage(alias, def)
}

export { SyntaxHighlighter, oneLight, oneDark }
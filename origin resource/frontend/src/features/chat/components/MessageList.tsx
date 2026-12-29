import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check, ChevronDown, ChevronLeft, ChevronRight, Copy, CornerDownRight,
  Loader2, Pencil, RefreshCw, Sparkles,
} from 'lucide-react'
import { AttachmentIcon } from '../attachmentIcon'
import { useStore } from '../../../store'
import { Markdown } from './Markdown'
import { ToolCallBlock } from './ToolCallBlock'
import { activePathOf } from '../exportConversation'
import type { Message } from '../../../types'

const EMPTY_SIBLINGS: Message[] = []

/**
 * 当前激活路径 + 预计算的「同 parent 同角色兄弟」表。
 *
 * 原来每条消息的 BranchNav 都订阅整个 tree，并在每次渲染时 filter+sort 全部
 * 消息——流式输出每个 token 都触发一遍，消息一多就是 O(n²)。这里把兄弟分组集中
 * 算一次（O(n log n)），并用 ref 缓存按 id 签名复用数组引用：历史消息的兄弟集合
 * 在流式期间不变，引用稳定，配合下面的 memo 就能整条跳过重渲染。
 */
function useMessageTree() {
  const tree = useStore((s) => s.tree)
  const path = useMemo(() => activePathOf(tree), [tree])
  const cacheRef = useRef<Map<string, { sig: string; arr: Message[] }>>(new Map())
  const siblingsMap = useMemo(() => {
    const groups = new Map<string, Message[]>()
    if (tree) {
      for (const m of tree.messages) {
        if (m.id.startsWith('temp-')) continue
        const key = `${m.parent_id ?? ''}|${m.role}`
        let arr = groups.get(key)
        if (!arr) { arr = []; groups.set(key, arr) }
        arr.push(m)
      }
    }
    const result = new Map<string, Message[]>()
    const nextCache = new Map<string, { sig: string; arr: Message[] }>()
    for (const [key, arr] of groups) {
      arr.sort((a, b) => a.created_at.localeCompare(b.created_at))
      const sig = arr.map((m) => m.id).join(',')
      const prev = cacheRef.current.get(key)
      const stable = prev && prev.sig === sig ? prev.arr : arr
      result.set(key, stable)
      nextCache.set(key, { sig, arr: stable })
    }
    cacheRef.current = nextCache
    return result
  }, [tree])
  return { path, siblingsMap }
}

/** 分支导航：兄弟列表由上层预计算传入，不再各自订阅整棵树。 */
const BranchNav = memo(function BranchNav({ msg, siblings }: { msg: Message; siblings: Message[] }) {
  const switchBranch = useStore((s) => s.switchBranch)
  const streaming = useStore((s) => s.streaming)
  if (siblings.length < 2) return null
  const idx = siblings.findIndex((m) => m.id === msg.id)
  if (idx < 0) return null
  return (
    <span className="branch-nav">
      <button
        disabled={idx <= 0 || streaming}
        onClick={() => switchBranch(siblings[idx - 1].id)}
      >
        <ChevronLeft size={13} />
      </button>
      <span>{idx + 1} / {siblings.length}</span>
      <button
        disabled={idx >= siblings.length - 1 || streaming}
        onClick={() => switchBranch(siblings[idx + 1].id)}
      >
        <ChevronRight size={13} />
      </button>
    </span>
  )
})

function CopyAction({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      title="复制"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        } catch {
          useStore.getState().setError('复制失败，请选中文字后按 Ctrl+C 复制')
        }
      }}
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  )
}

function ThinkingBlock({ msg }: { msg: Message }) {
  const [open, setOpen] = useState(false)
  const isThinking = !!msg.streaming && !!msg.thinkingOpen
  const show = isThinking || open
  if (!msg.thinking) return null
  return (
    <div className="thinking-block">
      <button className="thinking-toggle" onClick={() => setOpen((v) => !v)}>
        {isThinking ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
        {isThinking ? '正在思考…' : '思考过程'}
        <ChevronDown size={13} style={{ transform: show ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
      </button>
      {show && <div className="thinking-body">{msg.thinking}</div>}
    </div>
  )
}

const UserMessage = memo(function UserMessage({ msg, siblings }: { msg: Message; siblings: Message[] }) {
  const sendMessage = useStore((s) => s.sendMessage)
  const streaming = useStore((s) => s.streaming)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')

  const submitEdit = () => {
    if (streaming || (!draft.trim() && !msg.attachments?.length)) return
    setEditing(false)
    // 编辑重发：以原消息的 parent 为父节点新建分支
    sendMessage(draft, msg.attachments || [], { parentId: msg.parent_id })
  }

  if (editing) {
    return (
      <div className="msg-row user">
        <div className="user-bubble editing">
          <textarea
            autoFocus
            value={draft}
            rows={Math.min(10, draft.split('\n').length + 1)}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submitEdit()
              }
              if (e.key === 'Escape') setEditing(false)
            }}
          />
          <div className="edit-actions">
            <button className="btn-ghost" onClick={() => setEditing(false)}>取消</button>
            <button className="btn-primary" onClick={submitEdit}>发送</button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="msg-row user">
      <div className="user-col">
        {msg.attachments?.length > 0 && (
          <div className="attach-list in-msg">
            {msg.attachments.map((a) => (
              <div className="attach-card" key={a.id}>
                {a.kind === 'image' && a.preview ? (
                  <img src={a.preview} alt={a.name} />
                ) : (
                  <AttachmentIcon kind={a.kind} size={15} />
                )}
                <span className="name">{a.name}</span>
              </div>
            ))}
          </div>
        )}
        {msg.content && <div className="user-bubble">{msg.content}</div>}
        <div className="msg-actions">
          <BranchNav msg={msg} siblings={siblings} />
          <CopyAction text={msg.content} />
          {!msg.id.startsWith('temp-') && (
            <button
              title="编辑"
              disabled={streaming}
              onClick={() => {
                setDraft(msg.content)
                setEditing(true)
              }}
            >
              <Pencil size={13} />
            </button>
          )}
        </div>
      </div>
    </div>
  )
})

const AssistantMessage = memo(function AssistantMessage(
  { msg, isLast, siblings }: { msg: Message; isLast: boolean; siblings: Message[] },
) {
  const sendMessage = useStore((s) => s.sendMessage)
  const streaming = useStore((s) => s.streaming)
  // 流式期间正文每个 token 都在长，直接交给 Markdown 会逐 token 重跑
  // remark/rehype/KaTeX/高亮。useDeferredValue 让重解析延后到空闲帧，
  // 结束时（streaming=false）立刻用完整正文，不丢内容。
  const deferredContent = useDeferredValue(msg.content)
  const renderedContent = msg.streaming ? deferredContent : msg.content
  return (
    <div className="msg-row assistant">
      <div className="assistant-block">
        <ThinkingBlock msg={msg} />
        {msg.tool_calls?.map((call) => (
          <ToolCallBlock key={call.call_id} call={call} />
        ))}
        {msg.content ? (
          <>
            <Markdown content={renderedContent} messageId={msg.id} />
            {msg.streaming && <span className="stream-cursor" />}
          </>
        ) : (
          // 工具正在跑时它自己的气泡已经在转圈了，再加一行「正在生成」会重复。
          msg.streaming && !msg.thinking && !msg.tool_calls?.length && (
            <div className="typing-hint">
              <Loader2 size={14} className="spin" /> 正在生成…
            </div>
          )
        )}
        {!msg.streaming && (
          <div className="msg-actions">
            <BranchNav msg={msg} siblings={siblings} />
            <CopyAction text={msg.content} />
            {!msg.id.startsWith('temp-') && (
              <>
                <button
                  title="重新生成"
                  disabled={streaming}
                  onClick={() => sendMessage('', [], { regenerateFrom: msg.id })}
                >
                  <RefreshCw size={13} />
                </button>
                {isLast && msg.content && (
                  <button
                    title="继续生成（接着写完，不另起一条）"
                    disabled={streaming}
                    onClick={() => sendMessage('', [], { continueFrom: msg.id })}
                  >
                    <CornerDownRight size={13} />
                  </button>
                )}
              </>
            )}
            {msg.model && <span className="model-tag">{msg.model}</span>}
          </div>
        )}
      </div>
    </div>
  )
})

function Welcome() {
  const hour = new Date().getHours()
  const greeting = hour < 6 ? '夜深了' : hour < 12 ? '早上好' : hour < 18 ? '下午好' : '晚上好'
  return (
    <div className="welcome">
      <div className="welcome-logo">✳</div>
      <h1>{greeting}，有什么可以帮你的？</h1>
    </div>
  )
}

/** 根据当前激活分支渲染消息，并负责流式回答期间的跟随滚动。 */
export function MessageList() {
  const { path, siblingsMap } = useMessageTree()
  const currentId = useStore((s) => s.currentId)
  const streaming = useStore((s) => s.streaming)
  const loading = useStore((s) => !!s.currentId && !s.tree)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickBottom = useRef(true)

  // 流式输出时自动滚动到底部（用户上滚则暂停）
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      stickBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    }
    el.addEventListener('scroll', onScroll)
    return () => el.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const el = scrollRef.current
    if (el && stickBottom.current) el.scrollTop = el.scrollHeight
  }, [path, streaming])

  // 切换会话时滚到底
  useEffect(() => {
    stickBottom.current = true
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [currentId])

  if (loading) {
    return <div className="messages" ref={scrollRef}><div className="typing-hint" role="status"><Loader2 size={14} className="spin" /> 正在加载对话…</div></div>
  }

  if (!currentId || path.length === 0) {
    return (
      <div className="messages" ref={scrollRef}>
        <Welcome />
      </div>
    )
  }

  return (
    <div className="messages" ref={scrollRef}>
      <div className="messages-inner">
        {path.map((m, i) => {
          const siblings = siblingsMap.get(`${m.parent_id ?? ''}|${m.role}`) ?? EMPTY_SIBLINGS
          return m.role === 'user'
            ? <UserMessage key={m.id} msg={m} siblings={siblings} />
            : <AssistantMessage key={m.id} msg={m} isLast={i === path.length - 1} siblings={siblings} />
        })}
      </div>
    </div>
  )
}
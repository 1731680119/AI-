import { lazy, Suspense } from 'react'
import { PanelLeftOpen, X } from 'lucide-react'
import { useStore } from '../store'
import { Sidebar } from '../components/layout/Sidebar'
import { MessageList } from '../features/chat/components/MessageList'
import { Composer } from '../features/chat/components/Composer'
import { ExportMenu } from '../features/chat/components/ExportMenu'
import { CodeExecConfirm } from '../features/chat/components/CodeExecConfirm'
import { useInitializeApp } from './useInitializeApp'

// 重量级且非首屏必需的页面/弹窗按需加载，把它们移出首屏 bundle：
// 图片页只在切到图片模式时加载；Artifact 面板和_project 弹窗按状态门控；
// 设置弹窗带全局脏标记/关窗监听，必须常挂载，但用 Suspense 异步加载，
// 首屏聊天界面不必等它解析完就能画出来。
const ArtifactPanel = lazy(() =>
  import('../features/artifacts/components/ArtifactPanel').then((m) => ({ default: m.ArtifactPanel })))
const SettingsModal = lazy(() =>
  import('../features/settings/components/SettingsModal').then((m) => ({ default: m.SettingsModal })))
const ImagePage = lazy(() =>
  import('../features/images/components/ImagePage').then((m) => ({ default: m.ImagePage })))
const ProjectModal = lazy(() =>
  import('../features/projects/components/ProjectModal').then((m) => ({ default: m.ProjectModal })))

/** 应用外壳：只组合全局布局和功能页面，不在这里实现具体业务。 */
export default function App() {
  useInitializeApp()
  const sidebarOpen = useStore((s) => s.sidebarOpen)
  const setSidebarOpen = useStore((s) => s.setSidebarOpen)
  const currentId = useStore((s) => s.currentId)
  const conversations = useStore((s) => s.conversations)
  const artifact = useStore((s) => s.artifact)
  const projectEditing = useStore((s) => s.projectEditing)
  const error = useStore((s) => s.error)
  const setError = useStore((s) => s.setError)
  const mode = useStore((s) => s.mode)
  const images = useStore((s) => s.images)
  const selectedImageId = useStore((s) => s.selectedImageId)
  const contextNotice = useStore((s) => s.contextNotice)
  const setContextNotice = useStore((s) => s.setContextNotice)

  const chatTitle = conversations.find((c) => c.id === currentId)?.title
  const imageTitle = images.find((r) => r.id === selectedImageId)?.prompt
  const title = mode === 'image' ? (imageTitle || '图片生成') : (chatTitle || '新对话')

  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        <div className="topbar">
          {!sidebarOpen && (
            <button className="icon-btn" title="展开侧栏" onClick={() => setSidebarOpen(true)}>
              <PanelLeftOpen size={17} />
            </button>
          )}
          <span className="topbar-title">{title}</span>
          {mode === 'chat' && <ExportMenu />}
        </div>

        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button className="icon-btn" onClick={() => setError(null)}><X size={14} /></button>
          </div>
        )}

        {mode === 'chat' && contextNotice && (
          <div className="context-banner">
            <span>
              {contextNotice.error
                ? `上下文压缩未成功：${contextNotice.error}`
                : `对话较长，已把前 ${contextNotice.dropped_messages} 条历史压缩成摘要`
                  + `（约 ${Math.round(contextNotice.before_chars / 1000)}k → ${Math.round(contextNotice.after_chars / 1000)}k 字）`}
            </span>
            <button className="icon-btn" onClick={() => setContextNotice(null)}><X size={14} /></button>
          </div>
        )}

        {mode === 'image' ? (
          <Suspense fallback={null}>
            <ImagePage />
          </Suspense>
        ) : (
          <div className={`content-row ${artifact ? 'with-artifact' : ''}`}>
            <div className="chat-column">
              <MessageList />
              <Composer />
            </div>
            {artifact && (
              <Suspense fallback={null}>
                <ArtifactPanel />
              </Suspense>
            )}
          </div>
        )}
      </main>
      <Suspense fallback={null}>
        <SettingsModal />
      </Suspense>
      {projectEditing && (
        <Suspense fallback={null}>
          <ProjectModal />
        </Suspense>
      )}
      {/* 挂在图片模式之外：确认框在任何界面下都必须弹出来，后端正等着答复。 */}
      <CodeExecConfirm />
    </div>
  )
}

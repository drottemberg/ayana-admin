import { useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import { Markdown } from '@tiptap/markdown'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type Props = {
  value: string
  onChange: (value: string) => void
  maxLength: number
  emailHtml: string
  emailContentPadding: boolean
  onEmailHtmlChange: (value: string) => void
  hasEmail: boolean
  hasChat: boolean
}

export function CampaignMessageEditor({ value, onChange, maxLength, emailHtml, emailContentPadding, onEmailHtmlChange, hasEmail, hasChat }: Props) {
  const [linkEditorOpen, setLinkEditorOpen] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const [imageEditorOpen, setImageEditorOpen] = useState(false)
  const [imageUrl, setImageUrl] = useState('')
  const [imageError, setImageError] = useState('')
  const [htmlMode, setHtmlMode] = useState(false)
  const [htmlSource, setHtmlSource] = useState('')
  const [htmlError, setHtmlError] = useState('')
  const lastEditorMarkdown = useRef(value)
  const savedSelection = useRef<{ from: number; to: number } | null>(null)
  const imageSelection = useRef<{ from: number; to: number } | null>(null)
  const editor = useEditor({
    extensions: [StarterKit, Image.configure({ HTMLAttributes: { class: 'max-h-72 max-w-full object-contain' } }), Markdown],
    content: value,
    contentType: 'markdown',
    immediatelyRender: false,
    onUpdate: ({ editor: current }) => {
      const markdown = current.getMarkdown()
      lastEditorMarkdown.current = markdown
      onChange(markdown)
    },
    editorProps: {
      attributes: {
        name: 'campaignMessage',
        autocomplete: 'off',
        'data-1p-ignore': 'true',
        'data-lpignore': 'true',
        class: 'min-h-36 w-full px-3 py-2 text-sm outline-none [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:italic',
      },
    },
  })

  const selectionState = useEditorState({
    editor,
    selector: ({ editor: current }) => current ? ({
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      strike: current.isActive('strike'),
      link: current.isActive('link'),
      bulletList: current.isActive('bulletList'),
      orderedList: current.isActive('orderedList'),
    }) : null,
  })

  useEffect(() => {
    if (!editor) return
    if (value === lastEditorMarkdown.current || editor.getMarkdown() === value) {
      lastEditorMarkdown.current = value
      return
    }
    editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false })
    lastEditorMarkdown.current = value
  }, [editor, value])

  if (!editor) return <div className="min-h-36 rounded-b-lg border border-input px-3 py-2 text-sm text-muted-foreground">Loading editor…</div>

  const tools = [
    { label: 'Bold', run: () => editor.chain().focus().toggleBold().run(), active: selectionState?.bold ?? false },
    { label: 'Italic', run: () => editor.chain().focus().toggleItalic().run(), active: selectionState?.italic ?? false },
    { label: 'Strikethrough', run: () => editor.chain().focus().toggleStrike().run(), active: selectionState?.strike ?? false },
    { label: 'Link', run: () => {
      const { from, to } = editor.state.selection
      savedSelection.current = { from, to }
      setLinkUrl(String(editor.getAttributes('link').href ?? ''))
      setLinkEditorOpen((open) => !open)
    }, active: selectionState?.link ?? false },
    { label: 'Image', run: () => {
      const { from, to } = editor.state.selection
      imageSelection.current = { from, to }
      setImageError('')
      setImageEditorOpen((open) => !open)
    }, active: false },
    { label: 'Bulleted list', run: () => editor.chain().focus().toggleBulletList().run(), active: selectionState?.bulletList ?? false },
    { label: 'Numbered list', run: () => editor.chain().focus().toggleOrderedList().run(), active: selectionState?.orderedList ?? false },
  ]

  const applyLink = () => {
    const input = linkUrl.trim()
    const href = /^https?:\/\//i.test(input) ? input : `https://${input}`
    try {
      const parsed = new URL(href)
      if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) return
    } catch {
      return
    }

    const selection = savedSelection.current ?? editor.state.selection
    const chain = editor.chain().focus().setTextSelection(selection)
    if (selection.from === selection.to && !editor.isActive('link')) {
      chain.insertContent({
        type: 'text',
        text: href,
        marks: [{ type: 'link', attrs: { href } }],
      }).run()
    } else {
      chain.extendMarkRange('link').setLink({ href }).run()
    }
    savedSelection.current = null
    setLinkUrl(href)
    setLinkEditorOpen(false)
  }

  const applyImage = () => {
    const src = imageUrl.trim()
    try {
      const parsed = new URL(src)
      if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) throw new Error('Enter a public HTTPS image or GIF URL.')
      setImageError('')
      const selection = imageSelection.current ?? editor.state.selection
      editor.chain().focus().setTextSelection(selection).setImage({ src, alt: 'Image' }).run()
      imageSelection.current = null
      setImageUrl('')
      setImageEditorOpen(false)
    } catch (error) {
      setImageError(error instanceof Error ? error.message : 'Could not add this image.')
    }
  }

  const applyHtml = () => {
    if (htmlSource.length > 100000) return setHtmlError('HTML must be 100,000 characters or fewer.')
    onEmailHtmlChange(htmlSource)
    setHtmlError('')
    setHtmlMode(false)
  }

  return (
    <div>
      <div className="flex flex-wrap gap-1 rounded-t-md border border-b-0 border-input bg-muted/40 p-1">
        {tools.map((tool) => (
          <Button
            key={tool.label}
            type="button"
            variant={tool.active ? 'secondary' : 'ghost'}
            size="sm"
            className="h-7 px-2 text-xs"
            aria-label={tool.label}
            aria-pressed={tool.active}
            disabled={htmlMode || Boolean(emailHtml && !hasChat)}
            onMouseDown={(event) => {
              event.preventDefault()
              tool.run()
            }}
            onClick={(event) => {
              // Preserve keyboard activation without running the command twice for a pointer click.
              if (event.detail === 0) tool.run()
            }}
          >{tool.label}</Button>
        ))}
        {hasEmail ? <Button
          type="button"
          variant={htmlMode ? 'secondary' : 'ghost'}
          size="sm"
          className="h-7 px-2 text-xs"
          aria-pressed={htmlMode}
          onClick={() => {
            if (htmlMode) { setHtmlMode(false); setHtmlError('') }
            else { setLinkEditorOpen(false); setImageEditorOpen(false); setHtmlSource(emailHtml || editor.getHTML()); setHtmlError(''); setHtmlMode(true) }
          }}
        >HTML</Button> : null}
      </div>
      {linkEditorOpen ? (
        <div className="flex flex-wrap items-center gap-2 border-x border-input bg-background p-2">
          <Input
            type="url"
            value={linkUrl}
            onChange={(event) => setLinkUrl(event.target.value)}
            placeholder="https://example.com"
            aria-label="Hyperlink URL"
            className="min-w-48 flex-1"
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                applyLink()
              }
              if (event.key === 'Escape') setLinkEditorOpen(false)
            }}
          />
          <Button type="button" size="sm" onMouseDown={(event) => event.preventDefault()} onClick={applyLink}>Apply link</Button>
          {selectionState?.link ? (
            <Button type="button" size="sm" variant="outline" onMouseDown={(event) => event.preventDefault()} onClick={() => {
              editor.chain().focus().extendMarkRange('link').unsetLink().run()
              setLinkEditorOpen(false)
            }}>Remove link</Button>
          ) : null}
        </div>
      ) : null}
      {imageEditorOpen ? (
        <div className="grid gap-2 border-x border-input bg-background p-2">
          <div className="flex flex-wrap items-center gap-2">
            <Input type="url" value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} placeholder="https://example.com/image.gif" aria-label="Image or GIF URL" className="min-w-48 flex-1" onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); applyImage() } }} />
            <Button type="button" size="sm" disabled={!imageUrl.trim()} onMouseDown={(event) => event.preventDefault()} onClick={applyImage}>Insert image</Button>
          </div>
          {imageError ? <p className="text-xs text-destructive">{imageError}</p> : null}
        </div>
      ) : null}
      {htmlMode ? <div className="grid gap-2 rounded-b-md border border-input bg-background p-2">
        <Textarea
          value={htmlSource}
          onChange={(event) => setHtmlSource(event.target.value)}
          aria-label="Message HTML source"
          spellCheck={false}
          className="min-h-48 max-h-80 resize-y font-mono text-xs"
        />
        {htmlError ? <p className="text-xs text-destructive" role="alert">{htmlError}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => { setHtmlMode(false); setHtmlError('') }}>Cancel</Button>
          <Button type="button" size="sm" onClick={applyHtml}>Apply HTML</Button>
        </div>
      </div> : <div className="rounded-b-md border border-input bg-background">
        {emailHtml && hasEmail ? <div className="p-2">
          <div className="mb-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Email HTML preview · source preserved ({emailHtml.length}/100000)</span>
            <Button type="button" size="sm" variant="outline" onClick={() => onEmailHtmlChange('')}>Remove email HTML</Button>
          </div>
          <iframe title="Email HTML preview" sandbox="" referrerPolicy="no-referrer" srcDoc={`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:${emailContentPadding ? '40px' : '0'};}@media(max-width:620px){body{padding:${emailContentPadding ? '28px 22px' : '0'};}}</style></head><body>${emailHtml}</body></html>`} className="h-72 w-full rounded border border-input bg-white" />
        </div> : null}
        {hasChat || !emailHtml || !hasEmail ? <div className="max-h-80 overflow-y-auto">
          {emailHtml && hasChat ? <p className="border-t border-input px-3 pt-2 text-xs font-medium">WhatsApp and Telegram message</p> : null}
          <EditorContent editor={editor} />
        </div> : null}
      </div>}
      <p className="mt-1 text-xs font-normal text-muted-foreground">{emailHtml && hasEmail ? (hasChat ? 'The rich text above is for WhatsApp and Telegram. The HTML source is sent unchanged to the email renderer.' : 'The HTML source is kept separately from the rich text message.') : `Rich text: maximum ${maxLength} characters. Use HTML for a custom email layout.`}</p>
    </div>
  )
}

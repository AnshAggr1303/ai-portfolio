"use client"

import { Prism as SyntaxHighlighter, type SyntaxHighlighterProps } from "react-syntax-highlighter"
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism"

// A file of its own: the highlighter is by far the heaviest thing in the chat, so it is downloaded
// only when a reply has code in it
export default function CodeBlock({ children, ...props }: Omit<SyntaxHighlighterProps, "style">) {
  return (
    <SyntaxHighlighter style={oneDark} PreTag="div" className="rounded-lg my-4" {...props}>
      {children}
    </SyntaxHighlighter>
  )
}

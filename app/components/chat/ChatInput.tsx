"use client"

import { ArrowUp, ChevronDown, ChevronUp } from "lucide-react"
import type React from "react"
import { categoryButtons } from "../../constants/quickQuestions"
import { motion } from "framer-motion"
import type { Message } from "../../types/chat"
import { MAX_MESSAGE_CHARS } from "../../lib/chatLimits"
import { GlassSurface } from "../ui/GlassSurface"
import styles from "./composerGlint.module.css"

interface ChatInputProps {
  inputValue: string
  setInputValue: (value: string) => void
  isLoading: boolean
  // The question from the address is still being answered, so nothing else can be sent yet
  isAnsweringFirst: boolean
  showQuickQuestions: boolean
  setShowQuickQuestions: (show: boolean) => void
  handleSendMessage: (messageContent?: string) => void
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>
}

export default function ChatInput({
  inputValue,
  setInputValue,
  isLoading,
  isAnsweringFirst,
  showQuickQuestions,
  setShowQuickQuestions,
  handleSendMessage,
  textareaRef,
  setMessages,
}: ChatInputProps) {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing && inputValue.trim()) {
      e.preventDefault()
      handleSendMessage()
    }
  }

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (inputValue.trim()) {
      handleSendMessage()
    }
  }

  return (
    <div className="flex-shrink-0">
      <div className="max-w-4xl mx-auto px-4 py-4">
        {/* Quick Questions */}
        {showQuickQuestions && (
          <div className="mb-6">
            <div className="flex justify-center mb-4">
              <button
                onClick={() => setShowQuickQuestions(false)}
                className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors px-3 py-2 rounded-lg hover:bg-muted"
              >
                <ChevronUp className="w-4 h-4" />
                Hide quick questions
              </button>
            </div>
            <div className="flex justify-center">
              <div className="flex flex-wrap gap-2 justify-center max-w-3xl">
                {categoryButtons.map((category, index) => {
                  const IconComponent = category.icon

                  // Special handling for "More" button
                  if (category.key === "More") {
                    return (
                      <button
                        key={index}
                        onClick={() => {
                          // For "More", directly trigger the drawer without sending a message
                          const moreMessage: Message = {
                            id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
                            role: "assistant",
                            content: "", // Empty content since we're showing the drawer directly
                            timestamp: new Date(),
                            type: "more",
                          }

                          // Add the more message directly to trigger the drawer
                          setMessages((prev: Message[]) => [...prev, moreMessage])
                        }}
                        className="flex items-center gap-2 px-3 py-2 bg-muted hover:bg-input border border-border hover:border-input rounded-xl transition-all duration-200 text-sm group shadow-sm light:border-gray-200 light:bg-white light:hover:border-gray-300 light:hover:bg-gray-50"
                      >
                        <IconComponent className="w-4 h-4 flex-shrink-0" style={{ color: category.color }} />
                        <span className="text-foreground font-medium whitespace-nowrap">
                          {category.label}
                        </span>
                      </button>
                    )
                  }

                  // Regular handling for other buttons
                  return (
                    <button
                      key={index}
                      onClick={() => handleSendMessage(category.prompt)}
                      className="flex items-center gap-2 px-3 py-2 bg-muted hover:bg-input border border-border hover:border-input rounded-xl transition-all duration-200 text-sm group shadow-sm light:border-gray-200 light:bg-white light:hover:border-gray-300 light:hover:bg-gray-50"
                    >
                      <IconComponent className="w-4 h-4 flex-shrink-0" style={{ color: category.color }} />
                      <span className="text-foreground font-medium whitespace-nowrap">
                        {category.label}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {!showQuickQuestions && (
          <div className="mb-6 flex justify-center">
            <button
              onClick={() => setShowQuickQuestions(true)}
              className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors px-4 py-2 rounded-lg hover:bg-muted"
            >
              <ChevronDown className="w-4 h-4" />
              Show quick questions
            </button>
          </div>
        )}

        {/* Input Field */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full">
          <form onSubmit={handleSubmit} className="relative w-full max-w-2xl mx-auto">
            {/* radius 28 on a 54px box gives a pill */}
            <GlassSurface
              radius={28}
              data-testid="composer"
              // The ring goes round the whole pill: the input inside it has no visible edge
              className="flex h-[54px] items-center gap-2 pr-2 pl-6 light:[--surface-shadow:inset_0_0_0_1px_#e5e5e9] light:[--surface:#ececf0] has-[input:focus-visible]:outline has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-link"
            >
              <span aria-hidden="true" data-testid="composer-glint" className={`${styles.glint} light:hidden`} />
              <input
                type="text"
                maxLength={MAX_MESSAGE_CHARS}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask me anything"
                className="w-full min-w-0 border-none bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
                disabled={isLoading}
              />
              <button
                type="submit"
                disabled={isLoading || isAnsweringFirst || !inputValue.trim()}
                aria-label="Send message"
                className="flex flex-shrink-0 items-center justify-center rounded-full bg-primary p-2 text-primary-foreground disabled:opacity-50 hover:bg-primary/90 transition-colors"
              >
                <ArrowUp className="h-5 w-5" />
              </button>
            </GlassSurface>
          </form>
        </motion.div>
      </div>
    </div>
  )
}
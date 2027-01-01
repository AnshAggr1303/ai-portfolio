import type React from "react"
import MessagesArea from "./MessagesArea"
import ChatInput from "./ChatInput"
import ThemeSwitch from "../ThemeSwitch"
import type { Message } from "../../types/chat"
import { ArrowLeft } from "lucide-react"
import { motion } from "framer-motion"

interface ChatScreenProps {
  messages: Message[]
  inputValue: string
  setInputValue: (value: string) => void
  isLoading: boolean
  isAnsweringFirst: boolean
  showQuickQuestions: boolean
  setShowQuickQuestions: (show: boolean) => void
  handleSendMessage: (messageContent?: string) => void
  messagesEndRef: React.RefObject<HTMLDivElement | null>
  textareaRef: React.RefObject<HTMLTextAreaElement | null>
  onSendMessage?: (message: string) => void
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>
  onBack?: () => void
}

export default function ChatScreen({
  messages,
  inputValue,
  setInputValue,
  isLoading,
  isAnsweringFirst,
  showQuickQuestions,
  setShowQuickQuestions,
  handleSendMessage,
  messagesEndRef,
  textareaRef,
  onSendMessage,
  setMessages,
  onBack,
}: ChatScreenProps) {
  return (
    <div className="flex flex-col h-screen relative light:bg-[#f9fafb]">
      {/* Apple-style Back Button */}
      {onBack && (
        <motion.button
          onClick={onBack}
          aria-label="Back"
          className="fixed top-6 left-6 z-50 w-9 h-9 bg-muted rounded-full flex items-center justify-center transition-all duration-200 hover:bg-input light:bg-transparent light:hover:bg-gray-100"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ 
            duration: 0.3,
            ease: [0.25, 0.46, 0.45, 0.94]
          }}
          whileTap={{ scale: 0.96 }}
        >
          <ArrowLeft className="h-5 w-5 text-foreground" strokeWidth={2.5} />
        </motion.button>
      )}

      {/* Top bar, right: level with the Back button */}
      <div className="fixed top-6 right-6 z-50 flex h-9 items-center">
        <ThemeSwitch />
      </div>

      {/* Messages Area */}
      <MessagesArea
        messages={messages}
        isLoading={isLoading}
        messagesEndRef={messagesEndRef}
        onSendMessage={onSendMessage || handleSendMessage}
      />

      {/* Chat Input */}
      <ChatInput
        inputValue={inputValue}
        setInputValue={setInputValue}
        isLoading={isLoading}
        isAnsweringFirst={isAnsweringFirst}
        showQuickQuestions={showQuickQuestions}
        setShowQuickQuestions={setShowQuickQuestions}
        handleSendMessage={handleSendMessage}
        textareaRef={textareaRef}
        setMessages={setMessages}
      />
    </div>
  )
}
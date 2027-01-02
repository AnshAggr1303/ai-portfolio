"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { content } from "../../../generated/content"
import { motion, type Variants } from "framer-motion"
import {
  Code,
  Cpu,
  PenTool,
  Users,
  FileText,
  Database,
  Globe,
  Smartphone,
  Brain,
  Palette,
  Terminal,
  GitBranch,
  Container,
  Eye,
  MessageSquare,
  Video,
  Presentation,
  Zap,
  Cloud,
  type LucideIcon,
} from "lucide-react"

// The names usable as `icon:` in content/skills.yml
const ICONS: Record<string, LucideIcon> = {
  code: Code,
  cpu: Cpu,
  pen: PenTool,
  users: Users,
  file: FileText,
  database: Database,
  globe: Globe,
  smartphone: Smartphone,
  brain: Brain,
  palette: Palette,
  terminal: Terminal,
  git: GitBranch,
  container: Container,
  eye: Eye,
  message: MessageSquare,
  video: Video,
  presentation: Presentation,
  zap: Zap,
  cloud: Cloud,
}

const icon = (name: string, className: string) => {
  const Icon = ICONS[name] ?? Code
  return <Icon className={className} />
}

const Skills = () => {
  const skillsData = content.skills.map((group) => ({
    category: group.title,
    icon: icon(group.icon, "h-5 w-5"),
    skills: group.items.map((item) => ({ name: item.name, icon: icon(item.icon, "h-4 w-4") })),
  }))

  // Animation variants
  const containerVariants: Variants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
      },
    },
  }

  const itemVariants: Variants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.5, ease: [0.19, 1, 0.22, 1] as const },
    },
  }

  const badgeVariants: Variants = {
    hidden: { opacity: 0, scale: 0.9 },
    visible: {
      opacity: 1,
      scale: 1,
      transition: { duration: 0.3, ease: "easeOut" as const },
    },
  }

  return (
    <motion.div
      initial={{ scale: 0.98, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ duration: 0.6, ease: [0.19, 1, 0.22, 1] as const }}
      data-testid="skills-card"
      className="mx-auto w-full max-w-5xl break-words rounded-4xl"
    >
      <Card className="w-full border-none px-0 pb-12 shadow-none bg-transparent">
        <CardHeader className="px-0 pb-1">
          <CardTitle className="text-foreground px-0 text-4xl font-bold">
            <h2>Skills & Expertise</h2>
          </CardTitle>
        </CardHeader>

        <CardContent className="px-0">
          <motion.div className="space-y-8 px-0" variants={containerVariants} initial="hidden" animate="visible">
            {skillsData.map((section, index) => (
              <motion.div key={index} className="space-y-3 px-0" variants={itemVariants}>
                <div className="flex items-center gap-2">
                  {section.icon}
                  <h3 className="text-accent-foreground text-lg font-semibold">{section.category}</h3>
                </div>

                <motion.div
                  className="flex flex-wrap gap-2"
                  variants={containerVariants}
                  initial="hidden"
                  animate="visible"
                >
                  {section.skills.map((skill, idx) => (
                    <motion.div
                      key={idx}
                      variants={badgeVariants}
                      whileHover={{
                        scale: 1.04,
                        transition: { duration: 0.2 },
                      }}
                    >
                      <span
                        data-testid="skill-chip"
                        className="flex items-center gap-2 rounded-full bg-[linear-gradient(180deg,#25282e,#17191d)] px-3 py-1.5 text-xs text-foreground light:rounded-[8px] light:border light:border-gray-700 light:bg-gray-800 light:bg-none light:text-gray-100 light:[&>svg]:size-3 light:[&>svg]:shrink-0"
                      >
                        {skill.icon}
                        {skill.name}
                      </span>
                    </motion.div>
                  ))}
                </motion.div>
              </motion.div>
            ))}
          </motion.div>
        </CardContent>
      </Card>
    </motion.div>
  )
}

export default Skills


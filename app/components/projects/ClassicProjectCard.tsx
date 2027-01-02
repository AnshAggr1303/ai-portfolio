import type { Project } from "@/lib/contentTypes"

// The light theme's card, from the original site's carousel: a black portrait tile with the
// project's line logo, and its label and title as real text over it. No glass, no tilt.
export function ClassicProjectCard({ project, onOpen }: { project: Project; onOpen: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Open ${project.title}`}
      onClick={onOpen}
      className="relative flex h-[378px] w-[265px] flex-col overflow-hidden rounded-[28px] bg-[#0b0a0a] text-left text-white motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:scale-[1.03]"
    >
      {project.art && (
        <img
          data-testid="project-art"
          src={project.art.dark}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}
      {/* Positioned so that the text is painted above the art */}
      <span className="relative block p-[38px]">
        <span className="block text-[19px] font-medium leading-7">{project.label}</span>
        <span className="block text-[35px] font-semibold leading-[43px] [text-wrap:balance]">{project.title}</span>
      </span>
    </button>
  )
}

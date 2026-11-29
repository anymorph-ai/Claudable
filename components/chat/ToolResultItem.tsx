import React, { useId, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ChevronRight,
  FilePen,
  FilePlus2,
  FileText,
  ListTodo,
  Search,
  SquareTerminal,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { isAbsolutePath, toRelativePath } from '@/lib/utils/path';

interface ToolResultItemProps {
  action: 'Edited' | 'Created' | 'Read' | 'Deleted' | 'Generated' | 'Searched' | 'Executed';
  filePath: string;
  content?: string;
  isExpanded?: boolean;
  onToggle?: (nextExpanded: boolean) => void;
}

const ACTION_ICONS: Record<ToolResultItemProps['action'], LucideIcon> = {
  Edited: FilePen,
  Created: FilePlus2,
  Read: FileText,
  Deleted: Trash2,
  Generated: ListTodo,
  Searched: Search,
  Executed: SquareTerminal,
};

const FILE_ACTIONS = new Set<ToolResultItemProps['action']>(['Edited', 'Created', 'Read', 'Deleted']);

const ToolResultItem: React.FC<ToolResultItemProps> = ({
  action,
  filePath,
  content,
  isExpanded: controlledExpanded,
  onToggle,
}) => {
  const [uncontrolledExpanded, setUncontrolledExpanded] = useState(false);
  const contentId = useId();
  const isControlled = typeof controlledExpanded === 'boolean';
  const isExpanded = isControlled ? controlledExpanded : uncontrolledExpanded;
  const hasContent = Boolean(content);

  const handleToggle = () => {
    if (!hasContent) return;
    const nextExpanded = !isExpanded;
    if (!isControlled) {
      setUncontrolledExpanded(nextExpanded);
    }
    onToggle?.(nextExpanded);
  };

  // File actions show project-relative paths. Commands and search patterns stay as written.
  const displayPath =
    FILE_ACTIONS.has(action) || isAbsolutePath(filePath) ? toRelativePath(filePath) : filePath;
  const ActionIcon = ACTION_ICONS[action] ?? SquareTerminal;

  return (
    <div>
      <div
        className={`-mx-1.5 flex h-7 min-w-0 items-center gap-2 rounded-md px-1.5 text-[13px] transition-colors ${
          hasContent ? 'cursor-pointer hover:bg-gray-100/80' : ''
        }`}
        onClick={handleToggle}
        role={hasContent ? 'button' : undefined}
        aria-expanded={hasContent ? Boolean(isExpanded) : undefined}
        aria-controls={hasContent ? contentId : undefined}
        tabIndex={hasContent ? 0 : -1}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            handleToggle();
          }
        }}
      >
        <ActionIcon className="h-3.5 w-3.5 shrink-0 text-gray-400" />
        <span className="shrink-0 text-gray-500">{action}</span>
        <span
          className="min-w-0 truncate rounded bg-gray-100 px-1.5 py-px font-mono text-xs text-gray-700"
          title={displayPath}
        >
          {displayPath}
        </span>
        {hasContent && (
          <ChevronRight
            className={`h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
          />
        )}
      </div>

      {hasContent && (
        <motion.div
          key={contentId}
          initial={false}
          animate={isExpanded ? { height: 'auto', opacity: 1 } : { height: 0, opacity: 0 }}
          transition={{ duration: 0.2 }}
          style={{ overflow: 'hidden', pointerEvents: isExpanded ? 'auto' : 'none' }}
          aria-hidden={!isExpanded}
          id={contentId}
        >
          <div className="mb-1 ml-5 mt-1 max-h-72 overflow-auto rounded-lg border border-gray-200 bg-gray-50 p-3">
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-gray-700">
              {content}
            </pre>
          </div>
        </motion.div>
      )}
    </div>
  );
};

export default ToolResultItem;

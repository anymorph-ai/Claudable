'use client';

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Brain, ChevronRight } from 'lucide-react';

interface ThinkingSectionProps {
  content: string;
  isExpanded?: boolean;
}

export default function ThinkingSection({ 
  content, 
  isExpanded: initialExpanded = false
}: ThinkingSectionProps) {
  const [isExpanded, setIsExpanded] = useState(initialExpanded);
  
  // Get first line as title
  const lines = content.split('\n').filter(line => line.trim());
  const firstLine = lines[0] || content.substring(0, 100);
  const restContent = lines.slice(1).join('\n');
  const hasMoreContent = lines.length > 1;
  
  // Parse content for special formatting
  const formatThinkingContent = (text: string) => {
    // Split by double asterisks for emphasis
    const parts = text.split(/\*\*(.*?)\*\*/g);
    
    return parts.map((part, index) => {
      // Odd indices are the emphasized text
      if (index % 2 === 1) {
        return (
          <span key={index} className="font-medium text-gray-600">
            {part}
          </span>
        );
      }
      
      // Format regular text with proper line breaks
      return part.split('\n').map((line, lineIndex) => (
        <React.Fragment key={`${index}-${lineIndex}`}>
          {lineIndex > 0 && <br />}
          {line}
        </React.Fragment>
      ));
    });
  };

  return (
    <div className="my-2 text-[13px] text-gray-500">
      {/* Always visible first line */}
      <div
        onClick={() => hasMoreContent && setIsExpanded(!isExpanded)}
        role={hasMoreContent ? 'button' : undefined}
        aria-expanded={hasMoreContent ? isExpanded : undefined}
        className={`flex min-w-0 items-center gap-1.5 ${hasMoreContent ? 'cursor-pointer hover:text-gray-700' : ''} transition-colors`}
      >
        <Brain className="h-3.5 w-3.5 shrink-0 text-gray-400" />
        <span className="min-w-0 truncate">
          {formatThinkingContent(firstLine.replace(/^\*\*/, '').replace(/\*\*$/, ''))}
        </span>
        {hasMoreContent && (
          <ChevronRight
            className={`h-3.5 w-3.5 shrink-0 text-gray-400 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
          />
        )}
      </div>
      
      {/* Expanded content - rest of the thinking */}
      {hasMoreContent && (
        <AnimatePresence>
          {isExpanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              style={{ overflow: 'hidden' }}
            >
              <div className="ml-[7px] mt-2 whitespace-pre-wrap border-l-2 border-gray-200 pl-3 leading-relaxed text-gray-500">
                {formatThinkingContent(restContent)}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      )}
    </div>
  );
}

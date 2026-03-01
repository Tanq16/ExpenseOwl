import React, { ReactNode } from 'react';

interface ReadTheDocsProps {
  children: ReactNode;
  className?: string;
}

export const ReadTheDocs: React.FC<ReadTheDocsProps> = ({ children, className = '' }) => {
  return (
    <p className={`read-the-docs text-gray-600 ${className}`}>
      {children}
    </p>
  );
};
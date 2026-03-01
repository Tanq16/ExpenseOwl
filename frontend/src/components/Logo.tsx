import React from 'react';

interface LogoProps {
  src: string;
  alt: string;
  className?: string;
  href?: string;
}

export const Logo: React.FC<LogoProps> = ({ src, alt, className = '', href }) => {
  const logoContent = <img src={src} className={`logo ${className}`} alt={alt} />;

  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {logoContent}
    </a>
  ) : (
    logoContent
  );
};
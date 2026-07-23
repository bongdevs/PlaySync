import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'PlaySync Scorer',
    short_name: 'PS Scorer',
    description: 'Touch-first scoring surface for PlaySync matches.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F6FBFB',
    theme_color: '#0B1414',
    orientation: 'portrait',
    icons: [
      {
        src: '/playsync-scorer-icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}

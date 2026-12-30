/// <reference types="vite/client" />

/** Plateforme visée par ce build : 'local', 'poki' ou 'crazygames'. */
declare const __PLATFORM__: 'local' | 'poki' | 'crazygames';
/** Vrai uniquement en développement et dans le build de test. Le code gardé par ce drapeau n'est pas livré. */
declare const __DEV_TOOLS__: boolean;

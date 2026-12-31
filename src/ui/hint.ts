import type { KeyAction } from '../config/input';
import type { HintId } from '../gameplay/tutorial';
import { el, icon, setData, type IconName } from './dom';
import { onLanguage, t } from './i18n';
import { empty } from './kit';

/** Ce que montre chaque aide : son dessin et les touches à presser. */
const HINTS: Record<HintId, { icon: IconName | null; keys: readonly KeyAction[] }> = {
  throttle: { icon: 'up', keys: ['throttle'] },
  steer: { icon: null, keys: ['left', 'right'] },
  handbrake: { icon: null, keys: ['handbrake'] },
  hide: { icon: 'hidden', keys: [] },
  leave: { icon: 'search', keys: [] },
  home: { icon: 'home', keys: [] },
};

/** Aide de la première fuite : un dessin, une touche, une phrase courte. Une seule à la fois. */
export class Hint {
  readonly root: HTMLElement;
  private readonly parent: HTMLElement;
  /** Nom d'une commande sur l'appareil du joueur ; `null` si l'écran montre déjà où appuyer. */
  label: (action: KeyAction) => string | null = () => null;
  private shown: HintId | null = null;
  private readonly unsubscribe: () => void;

  constructor(parent: HTMLElement) {
    this.parent = parent;
    this.root = el('div', 'hint', parent);
    this.root.setAttribute('role', 'status');
    this.unsubscribe = onLanguage(() => this.draw());
  }

  /** Change d'aide. Le texte de la précédente reste pendant qu'elle s'efface. */
  show(id: HintId | null): void {
    if (id === this.shown) return;
    this.shown = id;
    setData(this.root, 'on', id ? '1' : '0');
    // Le reste de l'affichage s'efface devant l'aide : voir hud.css.
    setData(this.parent, 'hint', id ? '1' : '0');
    this.draw();
  }

  /** À rappeler quand le clavier ou l'appareil change. */
  draw(): void {
    const { shown: id, root } = this;
    if (!id) return;
    const h = HINTS[id];
    empty(root);
    root.dataset.id = id;
    if (h.icon) icon(h.icon, root, 'hint-icon');
    const keys = h.keys.map(this.label).filter((k) => k !== null);
    if (keys.length) {
      const caps = el('span', 'keycaps', root);
      for (const k of keys) el('kbd', 'keycap', caps, k);
    }
    el('b', '', root, t(`hint.${id}`));
  }

  dispose(): void {
    this.unsubscribe();
    this.root.remove();
  }
}

/** Machine à états explicite : une transition non déclarée est refusée. */
export class StateMachine<S extends string> {
  private current: S;
  private readonly table: Readonly<Record<S, readonly S[]>>;
  private readonly onChange?: (to: S, from: S) => void;

  constructor(initial: S, table: Readonly<Record<S, readonly S[]>>, onChange?: (to: S, from: S) => void) {
    this.current = initial;
    this.table = table;
    this.onChange = onChange;
  }

  get state(): S {
    return this.current;
  }

  is(...states: S[]): boolean {
    return states.includes(this.current);
  }

  can(to: S): boolean {
    return this.table[this.current].includes(to);
  }

  /** Change d'état. Renvoie `false`, sans rien faire, si la transition n'est pas permise. */
  go(to: S): boolean {
    if (to === this.current || !this.can(to)) return false;
    const from = this.current;
    this.current = to;
    this.onChange?.(to, from);
    return true;
  }
}

/** Remembers cookies the way a browser does, honouring deletion. Enough for the sign in tests. */
export class CookieJar {
  private cookies = new Map<string, { value: string; attributes: string }>();

  absorb(response: Response): void {
    for (const line of response.headers.getSetCookie()) {
      const [pair = '', ...attributes] = line.split(';').map((part) => part.trim());
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq);
      const value = pair.slice(eq + 1);
      const gone = value === '' || attributes.some((a) => /^max-age=0$/i.test(a));
      if (gone) this.cookies.delete(name);
      else this.cookies.set(name, { value, attributes: attributes.join('; ') });
    }
  }

  get header(): string {
    return [...this.cookies].map(([name, { value }]) => `${name}=${value}`).join('; ');
  }

  has(name: string): boolean {
    return this.cookies.has(name);
  }

  value(name: string): string | undefined {
    return this.cookies.get(name)?.value;
  }

  attributes(name: string): string {
    return this.cookies.get(name)?.attributes ?? '';
  }

  set(name: string, value: string): void {
    this.cookies.set(name, { value, attributes: '' });
  }
}

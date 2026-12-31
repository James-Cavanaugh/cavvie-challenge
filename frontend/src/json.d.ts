/** Bundled JSON is large; each importer says what it holds instead of having it inferred. */
declare module "*.json" {
  const value: unknown;
  export default value;
}

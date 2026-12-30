/** The Journey's test reads and writes its saves with these. A page has no files, and its chapters need none. */
const none = (): never => { throw new Error('There are no files in a page'); };
export const existsSync = () => false;
export { none as appendFileSync, none as deserialize, none as readFileSync, none as serialize, none as writeFileSync };

import type { VaultItem } from "@pass1/crypto";

// What an item editor saves, shared by the web and phone editors.

export interface ItemFields {
  name: string;
  username: string;
  password: string;
  url: string;
  notes: string;
  favorite?: boolean;
}

/**
 * Input: the editor's fields. Output: the item to encrypt.
 * Empty optional fields are left out, so they don't take up space in the ciphertext.
 */
export function itemFromForm(fields: ItemFields): VaultItem {
  return {
    name: fields.name.trim(),
    password: fields.password,
    ...(fields.username.trim() && { username: fields.username.trim() }),
    ...(fields.url.trim() && { url: fields.url.trim() }),
    ...(fields.notes.trim() && { notes: fields.notes }),
    ...(fields.favorite && { favorite: true }),
  };
}

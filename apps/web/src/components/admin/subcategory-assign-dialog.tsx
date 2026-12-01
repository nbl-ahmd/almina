'use client';
import { useState } from 'react';
import { CategoryDialog, DialogActions, SelectField } from './category-dialog';

/** Places the ticked products of one section in a subcategory. Their section, price, stock and visibility do not change. */
export function SubcategoryAssignDialog({ subcategories, count, onClose, onApply }: {
  subcategories: { id: string; name: string }[]; count: number; onClose: () => void; onApply: (subcategory: string) => void;
}) {
  const [value, setValue] = useState<string | null>(null);
  const products = `${count} ${count === 1 ? 'product' : 'products'}`;
  return <CategoryDialog open onClose={onClose} title="Set subcategory" description={`Place ${products} in one subcategory. Section, price, stock and visibility stay as they are.`}>
    <form className="grid gap-4" onSubmit={event => { event.preventDefault(); if (value !== null) onApply(value === 'none' ? '' : value); }}>
      <SelectField label="Subcategory" value={value ?? ''} onChange={next => setValue(next || null)}
        options={[{ value: '', label: 'Choose a subcategory' }, ...subcategories.map(item => ({ value: item.id, label: item.name })), { value: 'none', label: 'No subcategory' }]} />
      <DialogActions pending={false} error="" submit={`Move ${products}`} onCancel={onClose} />
    </form>
  </CategoryDialog>;
}

'use client';
import { useState } from 'react';
import { CategoryDialog, DialogActions, SelectField } from './category-dialog';
import { Combobox } from './shadcn/combobox';
import { parsePlacement } from '../../lib/admin/taxonomy-options';

/** Lists the ticked products in one more place, or takes them out of one. Each product's main category, address, price,
 *  stock and visibility stay as they are. */
export function PlacementEditDialog({ options, count, onClose, onApply }: {
  options: { value: string; label: string }[]; count: number; onClose: () => void;
  onApply: (action: 'add' | 'remove', place: { category: string; subcategory?: string }) => void;
}) {
  const [action, setAction] = useState<'add' | 'remove'>('add');
  const [value, setValue] = useState('');
  const products = `${count} ${count === 1 ? 'product' : 'products'}`;
  return <CategoryDialog open onClose={onClose} title="Also list in" description={`List ${products} in another category, or take them out of one. Their own category, address, price, stock and visibility stay as they are.`}>
    <form className="grid gap-4" onSubmit={event => {
      event.preventDefault();
      const { category, subcategory } = parsePlacement(value);
      if (category) onApply(action, subcategory ? { category, subcategory } : { category });
    }}>
      <SelectField label="What to do" value={action} onChange={next => setAction(next === 'remove' ? 'remove' : 'add')}
        options={[{ value: 'add', label: 'List in this category too' }, { value: 'remove', label: 'Stop listing in this category' }]} />
      <div className="grid gap-1.5">
        <label htmlFor="placement-edit-place" className="text-[13px] font-medium text-ink">Category</label>
        <Combobox id="placement-edit-place" value={value} options={options} onValueChange={setValue} limit={80} placeholder="Choose a category" searchPlaceholder="Search categories" />
      </div>
      <DialogActions pending={false} error="" submit={action === 'add' ? `List ${products}` : `Remove from ${products}`} onCancel={onClose} />
    </form>
  </CategoryDialog>;
}

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { StockBadge } from './stock-badge';

describe('StockBadge', () => {
  const stock = new Map([['a', 3], ['b', 0]]);

  it.each([['a', 'In stock'], ['b', 'Out of stock'], ['never-stocked', 'Out of stock']])('shows %s as %s', (id, label) => {
    render(<StockBadge stock={stock} productId={id} active />);
    expect(screen.getByText(label)).toBeTruthy();
    expect(screen.queryByText('Inactive')).toBeNull();
  });

  it('claims neither before stock is known, and still marks an inactive item', () => {
    render(<StockBadge stock={null} productId="a" active={false} />);
    expect(screen.queryByText(/stock/i)).toBeNull();
    expect(screen.getByText('Inactive')).toBeTruthy();
  });
});

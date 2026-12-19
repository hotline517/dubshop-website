# Approval and rollback — how it works and safety rules

## Approval
- Runs in **one database transaction**: either all chosen rows apply or none.
- Each product row is locked and re-checked: if its website price changed **after** the file was uploaded, that row is **not applied** and marked `conflict` (the later edit wins). Re-upload to price it again.
- For each applied row the system records in `catalog_price_history`: old price, new price, approver, time, source `import`, batch id, SKU. The batch records filename, file SHA-256, uploader, approver and times; the original file is stored.
- Rows not chosen are marked `rejected`. A batch can only be decided once.
- Never changes: SKU/ID, stock, images, name, finish, hidden flag. Never deletes products.

## Import history
Shows every upload: date, file, rows, status (Waiting for review / Approved / Partly approved / Rejected / Rolled back / Partly rolled back), uploaded by, approved by + when, rows applied, rolled back by + when.

## Rollback
1. Import history → **Roll back…** on an approved batch.
2. Preview lists each applied product: current price, price it will restore to, action.
   - **restore** — current price is still the imported price and nothing else changed it since.
   - **manual reconciliation** — the price was changed after the import (admin edit or another import). It is **not touched**; check it by hand.
3. **Confirm rollback** (explicit confirmation required). Restored rows return to the previous price *and* previous verified/label state. Each restore is written to price history.

## Rules for staff
- Always download the discrepancy report before approving a big list.
- Check every "Large change" row.
- Do not approve rows you have not checked; approving marks the price **verified** to customers.

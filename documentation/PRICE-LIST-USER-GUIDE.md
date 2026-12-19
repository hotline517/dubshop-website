# Price List Management — user guide (admin)

Where: Admin panel → **Price List Management** tab. Admin accounts only.

## 1. Get the file
- **Download current prices (.csv)** — every product with its SKU and website price already filled in. Easiest: edit the *Regular Price* column only.
- Or **Download template (.xlsx / .csv)** — blank, with instructions sheet.

## 2. Fill it in
| Column | Rule |
|---|---|
| **SKU** (required) | DubShop product ID exactly as shown, e.g. `mag-257`, `row-266`, `x4-12`. Products are matched by SKU only — **never by name**. |
| **Regular Price** (required) | Number > 0, max 2 decimals. `₱`, `PHP` and commas are allowed (`₱35,999.50`). |
| **Currency** (required) | `PHP` |
| Product Name, Brand, Model, Rim Size, Rim Width, Finish / Color | Optional. If filled, they must agree with the product — a mismatch stops the row for review (catches a wrong SKU). |
| Promotional Price | Recorded but **not applied** (the website has no promo field). |
| Effective Date | Recorded only. Prices change when an admin approves, not on that date. |
| Remarks | Free text. |
Do not type formulas (`=…`). Formula cells are never calculated; the row goes to review. Save as normal `.xlsx` (not `.xlsm`) or `.csv`, max 5 MB / 5,000 rows.

## 3. Upload and check
Choose the file → **Upload and check**. **No price changes at this point.** Every row gets a status:

| Status | Meaning | Can approve? |
|---|---|---|
| READY FOR APPROVAL | Same as website price; approving marks it verified | Yes |
| PRICE CHANGE DETECTED | New price; shows difference and % ("Large change" if > 50%) | Yes |
| SKU NOT FOUND | No product with that SKU | No — fix file |
| DUPLICATE RECORD | Same SKU more than once in the file | No |
| INVALID PRICE | Empty, zero, negative, text, > 2 decimals | No |
| AMBIGUOUS MATCH | No SKU (name only) or SKU matches more than one product | No |
| NEEDS MANUAL REVIEW | Formula, wrong currency, or description does not match product | No |

Tick **Show only rows that need attention** to filter. **Download discrepancy report** gives a CSV of all rows and messages.

## 4. Decide
- **Approve selected** — tick rows, confirm.
- **Approve all valid** — all READY + CHANGE rows.
- **Reject import** — nothing changes; kept in history.
- **Return to editing** — close the review, fix the file, upload again (the old upload stays pending/unused).

After approval the price shows on the site and the **"For price confirmation" label is removed** for that product (price verified). Products not approved keep their current price and label.

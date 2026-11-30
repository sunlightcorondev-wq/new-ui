# Sunlight Hotel Requisitions — User Manual

Welcome to the **Sunlight Hotel Requisition and Inventory Management System**. This system is customized to streamline the workflow between various hotel departments and the Purchasing Department, allowing for real-time tracking, stock management, and administrative control.

---

## 1. Introduction for Hotel Staff

This system operates as a unified procurement portal. Department heads and authorized hotel staff can request inventory items directly from the central hotel warehouse or recommend items for custom purchase if warehouse supplies are insufficient. 

To maintain high visual quality, accountability, and offline-resilience, the system employs direct cloud synchronization alongside secure local-fallback databases.

---

## 2. Sidebar Navigation Guide

The navigation menu provides easy access to the core modules of the application:

*   **Dashboard**: Offers high-level metrics, monthly expenditure trends, department breakdowns, and warning notifications (e.g., low stock levels).
*   **Requisitions**: The central directory where all current and past requisitions are listed. From here, users can track state changes, view justifications, and admins can process requests.
*   **New Request**: The interactive form used by department heads to submit new requisition orders.
*   **Inventory**: Displays current warehouse stock levels, unit costs, and minimum (PAR) thresholds.
*   **Department Head**: An administrative setting to declare official heads for each department for digital signatures.
*   **Settings**: Configure your default department, toggle themes (Light/Dark mode), configure background artwork, and manage admin credentials.

---

## 3. Tracking Cards & Dashboard Status Badges

To manage progress effectively, requisitions are categorized and tracked using clear badges and statuses:

### Requisition Statuses
1.  **Pending**: Newly submitted requisitions awaiting review from the department head or purchasing manager.
2.  **For Signing**: Approved requisitions waiting for appropriate digital signatures from department heads.
3.  **In Progress**: Active orders currently being fulfilled, sorted, or packaged.
4.  **For Pick Up**: Completed warehouse orders ready for collection by the requesting department.
5.  **Completed**: Fulfilled requisitions where items have been received.
6.  **Rejected / For Justification**: Requisitions returned due to budget limitations, errors, or requiring further explanation.

### Urgency & Stock Classifications (Remarks)
*   **Urgent**: Immediate high-priority requirements (e.g., critical guest requests or immediate maintenance).
*   **Stock Replenishment**: Standard inventory requests aiming to replenish departments to baseline levels.
*   **Event Stock**: Inventory requested specifically to cater to upcoming hotel events or functions (requires event date details).
*   **New/Replacement Item**: Requests for new items not previously stocked or replacements for existing inventory.
*   **Payment**: Requisitions related to payments, bills, recurring service settlements, or vendor invoice payments.

---

## 4. Step-by-Step: How to Process a Request

### Step A: Submitting a New Requisition (Hotel Staff)
1.  Navigate to **New Request** from the sidebar.
2.  Select your **Department** (if not already locked by your default settings).
3.  Enter the **Requester's Name** (will be automatically capitalized for database standardization).
4.  Choose the classification **Remarks / Priority** (Urgent, Stock Replenishment, Event Stock, New/Replacement Item, or Payment).
5.  Select **PR For**:
    *   **Local**: For items that can be sourced locally.
    *   **Manila**: For special items requiring central procurement in Manila.
6.  Select items from the interactive warehouse database or add custom items to your request.
7.  Click **Submit Requisition**. The system will intelligently divide items destined for direct warehouse release from those requiring custom purchase.

### Standardized Department PR Number Codes (`SGHC [CODE]-YYYY-MM-XXXX`)
Each department generates sequence numbers automatically:
*   **Cafeteria**: `SGHC CAF-YYYY-MM-XXXX`
*   **Main Kitchen**: `SGHC MK-YYYY-MM-XXXX`
*   **Front Office**: `SGHC FRO-YYYY-MM-XXXX`
*   **Housekeeping**: `SGHC HOU-YYYY-MM-XXXX`
*   **F&B Service**: `SGHC FNB-YYYY-MM-XXXX`
*   **Finance**: `SGHC FIN-YYYY-MM-XXXX`
*   **Laundry**: `SGHC LAU-YYYY-MM-XXXX`
*   **Purchasing**: `SGHC PUR-YYYY-MM-XXXX`
*   **Human Resource**: `SGHC HRM-YYYY-MM-XXXX`
*   **Admin**: `SGHC ADM-YYYY-MM-XXXX`
*   **Sports & Recreations**: `SGHC SNR-YYYY-MM-XXXX`
*   **Reservation**: `SGHC RES-YYYY-MM-XXXX`
*   **POMEC**: `SGHC POM-YYYY-MM-XXXX`
*   **Security**: `SGHC SEC-YYYY-MM-XXXX`

### Step B: Administrative Review & Item Actions (Admin Mode)
When logged in as an administrator (Purchasing department), you can review pending requests with unprecedented precision:

1.  Navigate to **Requisitions**.
2.  Click on any requisition row to expand and view detailed items.
3.  **Admin Level Item Controls**:
    *   **Decrease Qty**: If a department requests too many units, click **Decrease Qty**, input the allowed new quantity, enter the justification remark (e.g., "CAP ON HOUSEKEEPING SUPPLIES FOR THE MONTH"), and click **Confirm**.
    *   **Reject Item**: If an item is unapproved or out of budget, click **Reject Item**, enter your justification remarks, and click **Confirm**.
    *   **Restore Item**: Click **Restore Item** if any change was made in error to instantly reset the item back to its original quantity and state.
4.  The system will cleanly display the original requested quantities alongside strike-outs, new quantities, and the admin remarks.

### Step C: Processing Requisitions to Completion
1.  Review the overall requisition details.
2.  Click the prominent **Process to [Next Stage]** button (e.g., *Process to For signing*, *Process to In Progress*).
3.  Track the order status in real-time until it is marked **Completed**.

---

## 5. Departmental Inventory & Day-to-Day Stock Movements

### 1 Department = 1 Designated Inventory
Each department at Sunlight Hotel (Housekeeping, F&B Service, Main Kitchen, Cafeteria, Front Office, POMEC, Security, Laundry, Sports & Recreations, etc.) possesses its own designated, isolated stock catalog. Non-administrative staff immediately see their department's inventory upon clicking **Dept Inventory**. Administrators can switch between departments or view Central Warehouse SOH.

### Day-to-Day Stock In (+)
Record incoming inventory deliveries, warehouse withdrawal receipts, or supplier restocks:
1. Navigate to **Dept Inventory**.
2. Click **Stock In (+)** or click the **+ IN** quick button on any item.
3. Select an existing item or enter a new item description.
4. Input the quantity to add (supports decimals e.g., 2.5 or integers).
5. Specify the delivery source (e.g., *Warehouse Withdrawal Delivery*, *Received Purchase PR*), document voucher reference number, and sender.
6. Click **Confirm Stock In**. The item balance is instantly updated and an audit log entry is recorded.

### Day-to-Day Stock Out (-)
Record daily usage, kitchen prep, guest room setup, or shift consumption:
1. In **Dept Inventory**, click **Stock Out (-)** or click the **- OUT** quick button on any item.
2. Select the item being consumed and enter the quantity to deduct.
3. Choose the usage reason (e.g., *Daily Operations / Kitchen Prep*, *Guest Room Supply*, *Bar Station*, *Staff Meal*, *Damage / Waste*).
4. Enter the recipient staff member or station.
5. Click **Confirm Stock Out**. The on-hand balance decreases immediately and the transaction is added to the log.

### Movement Log & Audit Trail
Switch to the **Day-to-Day Movement Log** tab to inspect full chronological history:
* Filter by date (Today, Last 7 Days, All Time) or transaction type (Stock In / Stock Out).
* Review previous vs. new stock balances, reference vouchers, and staff timestamps.


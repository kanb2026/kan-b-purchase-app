

import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import './App.css'
import * as XLSX from 'xlsx'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')

function App() {
  const [session, setSession] = useState(null)
  const [tab, setTab] = useState('dashboard')
  const [engineers, setEngineers] = useState([])
  const [selectedEngineer, setSelectedEngineer] = useState(null)
  const [purchases, setPurchases] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  
const [engineer, setEngineer] = useState({
  name: '',
  phone: '',
  company: '',
  address: ''
})
const [historyEngineer, setHistoryEngineer] = useState('all')

const [purchase, setPurchase] = useState({
  engineer_id: '',
  invoice_no: '',
  purchase_date: new Date().toISOString().slice(0, 10),
  description: '',
  total_amount: '',
  paid_amount: ''
})
const [payments, setPayments] = useState([])
const [payment, setPayment] = useState({
  purchase_id: '',
  amount: '',
  payment_date: new Date().toISOString().slice(0, 10),
  payment_mode: '',
  notes: ''
})
const [editingPayment, setEditingPayment] = useState(null)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
    })

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, newSession) => setSession(newSession)
    )

    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session) loadData()
  }, [session])

 
async function loadData() {
  setLoading(true)
  setError('')

  const [engineerResult, purchaseResult, paymentResult] = await Promise.all([
    supabase.from('engineers')
      .select('*')
      .order('id', { ascending: false }),

    supabase.from('purchases')
      .select('*, engineers(name)')
      .order('id', { ascending: false }),

    supabase.from('payments')
      .select('*, purchases(invoice_no, engineer_id, engineers(name))')
      .order('id', { ascending: false })
  ])

  if (engineerResult.error || purchaseResult.error || paymentResult.error) {
    setError(
      engineerResult.error?.message ||
      purchaseResult.error?.message ||
      paymentResult.error?.message
    )
  } else {
    setEngineers(engineerResult.data || [])
    setPurchases(purchaseResult.data || [])
    setPayments(paymentResult.data || [])
  }

  setLoading(false)
}


  async function handleLogin(e) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const { error } = await supabase.auth.signInWithPassword({
      email, password
    })

    if (error) setError(error.message)
    setLoading(false)
  }

  async function addEngineer(e) {
    e.preventDefault()
    setError('')

    const { error } = await supabase.from('engineers').insert([engineer])

    if (error) {
      setError(error.message)
      return
    }

    setEngineer({ name: '', phone: '', company: '', address: '' })
    await loadData()
    setTab('engineerList')
    alert('Engineer added successfully!')
  }

  async function addPurchase(e) {
    e.preventDefault()
    setError('')

    const total = Number(purchase.total_amount)
    const paid = Number(purchase.paid_amount)

    if (!purchase.engineer_id || !purchase.invoice_no || !total ||
        total < 0 || paid < 0 || paid > total) {
      setError('Please check Engineer, Invoice and Amount details.')
      return
    }

    const { error } = await supabase.from('purchases').insert([{
      ...purchase,
      engineer_id: Number(purchase.engineer_id),
      total_amount: total,
      paid_amount: paid
    }])

    if (error) {
      setError(error.message)
      return
    }

    setPurchase({
      engineer_id: '', invoice_no: '',
      purchase_date: new Date().toISOString().slice(0, 10),
      description: '', total_amount: '', paid_amount: ''
    })
    
   await loadData()
setTab('purchaseList')
alert('Purchase saved successfully!')
}
function startEditPayment(p) {
  setEditingPayment(p)

  setPayment({
    purchase_id: String(p.purchase_id),
    amount: String(p.amount),
    payment_date: p.payment_date,
    payment_mode: p.payment_mode || '',
    notes: p.notes || ''
  })
  setTab('addPayment')
}
async function updatePayment(e) {
  e.preventDefault()

  if (!editingPayment) return

  const newAmount = Number(payment.amount)

  if (!newAmount || newAmount <= 0) {
    alert('Enter a valid payment amount')
    return
  }

  const selectedPurchase = purchases.find(
    p => Number(p.id) === Number(editingPayment.purchase_id)
  )

  if (!selectedPurchase) {
    alert('Purchase not found')
    return
  }

  const oldAmount = Number(editingPayment.amount)
  const oldPaidAmount = Number(selectedPurchase.paid_amount || 0)
  const newPaidAmount = oldPaidAmount - oldAmount + newAmount

  if (newPaidAmount > Number(selectedPurchase.total_amount)) {
    alert('Payment amount exceeds purchase total')
    return
  }

  const oldPayment = {
    amount: editingPayment.amount,
    payment_date: editingPayment.payment_date,
    payment_mode: editingPayment.payment_mode,
    notes: editingPayment.notes
  }

  const { error: paymentError } = await supabase
    .from('payments')
    .update({
      amount: newAmount,
      payment_date: payment.payment_date,
      payment_mode: payment.payment_mode,
      notes: payment.notes
    })
    .eq('id', editingPayment.id)

  if (paymentError) {
    alert(paymentError.message)
    return
  }

  const { error: purchaseError } = await supabase
    .from('purchases')
    .update({ paid_amount: newPaidAmount })
    .eq('id', editingPayment.purchase_id)

  if (purchaseError) {
    await supabase
      .from('payments')
      .update(oldPayment)
      .eq('id', editingPayment.id)

    alert(purchaseError.message)
    return
  }

  await loadData()

  setEditingPayment(null)
  setPayment({
    purchase_id: '',
    amount: '',
    payment_date: new Date().toISOString().slice(0, 10),
    payment_mode: '',
    notes: ''
  })

  alert('Payment updated successfully!')
}
  async function addPayment(e) {
    e.preventDefault()
    setError('')

    const amount = Number(payment.amount)

    const selectedPurchase = purchases.find(
      p => Number(p.id) === Number(payment.purchase_id)
    )

    if (!selectedPurchase || !amount || amount <= 0) {
      setError('Please select a purchase and enter a valid amount.')
      return
    }

    const oldPaid = Number(selectedPurchase.paid_amount || 0)
    const total = Number(selectedPurchase.total_amount || 0)

    if (oldPaid + amount > total) {
      setError('Payment amount exceeds pending balance.')
      return
    }

    setLoading(true)

    const { error: updateError } = await supabase
      .from('purchases')
      .update({ paid_amount: oldPaid + amount })
      .eq('id', Number(payment.purchase_id))

    if (updateError) {
      setError(updateError.message)
      setLoading(false)
      return
    }

    const { error: insertError } = await supabase
      .from('payments')
      .insert([{
        purchase_id: Number(payment.purchase_id),
        amount: amount,
        payment_date: payment.payment_date,
        payment_mode: payment.payment_mode,
        notes: payment.notes
      }])

    if (insertError) {
      await supabase
        .from('purchases')
        .update({ paid_amount: oldPaid })
        .eq('id', Number(payment.purchase_id))

      setError(insertError.message)
      setLoading(false)
      return
    }

    setPayment({
      purchase_id: '',
      amount: '',
      payment_date: new Date().toISOString().slice(0, 10),
      payment_mode: '',
      notes: ''
    })

    await loadData()
    setLoading(false)
    alert('Payment saved successfully!')
  }

function downloadPaymentReceipt(paymentItem) {
  const purchaseItem = purchases.find(
    p => Number(p.id) === Number(paymentItem.purchase_id)
  )

  if (!purchaseItem) {
    alert('Purchase details not found!')
    return
  }

  const engineerName =
    purchaseItem.engineers?.name || 'Engineer'

  const doc = new jsPDF()

  doc.setFontSize(20)
  doc.text('KAN-B DOORS & HARDWARE', 105, 20, {
    align: 'center'
  })

  doc.setFontSize(16)
  doc.text('PAYMENT RECEIPT', 105, 32, {
    align: 'center'
  })

  doc.setFontSize(11)

  doc.text(`Receipt No: ${paymentItem.id}`, 15, 48)
  doc.text(`Date: ${paymentItem.payment_date}`, 15, 58)
  doc.text(`Engineer: ${engineerName}`, 15, 68)
  doc.text(`Invoice No: ${purchaseItem.invoice_no}`, 15, 78)

  doc.text(
    `Payment Mode: ${paymentItem.payment_mode || '-'}`,
    15, 88
  )

  doc.setFontSize(15)
  doc.text(
    `Amount Received: Rs. ${Number(paymentItem.amount).toFixed(2)}`,
    15, 108
  )

  doc.setFontSize(11)

  doc.text(
    `Total Purchase: Rs. ${Number(purchaseItem.total_amount).toFixed(2)}`,
    15, 123
  )

  doc.text(
    `Total Paid: Rs. ${Number(purchaseItem.paid_amount || 0).toFixed(2)}`,
    15, 133
  )

  const balance =
    Number(purchaseItem.total_amount) -
    Number(purchaseItem.paid_amount || 0)

  doc.text(
    `Pending Balance: Rs. ${balance.toFixed(2)}`,
    15, 143
  )

  doc.text('Thank you for your payment!', 105, 165, {
    align: 'center'
  })

  doc.save(`KAN-B_Receipt_${paymentItem.id}.pdf`)
}


    


async function deleteEngineer(id) {
  const confirmDelete = window.confirm(
    'Are you sure you want to delete this engineer?'
  )

  if (!confirmDelete) return

  setLoading(true)
  setError('')

  // Check whether this engineer has purchases
  const { count, error: checkError } = await supabase
    .from('purchases')
    .select('id', { count: 'exact', head: true })
    .eq('engineer_id', id)

  if (checkError) {
    setError(checkError.message)
    setLoading(false)
    return
  }

  if (count > 0) {
    alert('Cannot delete! This engineer has purchase history.')
    setLoading(false)
    return
  }

  const { error } = await supabase
    .from('engineers')
    .delete()
    .eq('id', id)

  if (error) {
    setError(error.message)
    setLoading(false)
    return
  }

  await loadData()
  setLoading(false)
  alert('Engineer deleted successfully!')
}

  async function logout() {
    await supabase.auth.signOut()
    setTab('dashboard')
  }

  const totalPurchase = purchases.reduce(
    (sum, p) => sum + Number(p.total_amount || 0), 0
  )
  const totalPaid = purchases.reduce(
    (sum, p) => sum + Number(p.paid_amount || 0), 0
  )
  const pending = totalPurchase - totalPaid

  if (!session) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>KAN-B</h1>
          <p className="subtitle">Doors & Hardware</p>
          <h2>Admin Login</h2>
          <p>Purchase Management System</p>

          <form onSubmit={handleLogin}>
            <label>Email Address</label>
            <input type="email" value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Enter admin email" required />

            <label>Password</label>
            <input type="password" value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Enter password" required />

            {error && <p className="error">{error}</p>}
            <button disabled={loading}>
              {loading ? 'Please wait...' : 'LOGIN'}
            </button>
          </form>
          <p className="footer">© KAN-B Doors & Hardware</p>
        </div>
      </div>
    )
  }

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <h2>KAN-B</h2>
        <p className="side-subtitle">Doors & Hardware</p>

        <button onClick={() => setTab('dashboard')}>🏠 Dashboard</button>
        <button onClick={() => setTab('addEngineer')}>➕ Add Engineer</button>
        <button onClick={() => setTab('engineerList')}>👥 Engineer List</button>
        <button onClick={() => setTab('addPurchase')}>🧾 Add Purchase</button>
        <button onClick={() => setTab('addPayment')}>
  💰 Add Payment
</button>
        <button onClick={() => setTab('purchaseList')}>📋 Purchase History</button>
        <button onClick={() => setTab('balanceReport')}>
  📊 Pending Balance Report
</button>
        <button className="logout" onClick={logout}>Logout</button>
      </aside>

      <main className="main-content">
        <header className="page-header">
          <div>
            <h1>KAN-B Purchase Management</h1>
            <p>Welcome, ADMIN</p>
          </div>
          <button className="refresh" onClick={loadData}>↻ Refresh</button>
        </header>

        {error && <div className="error-box">{error}</div>}
        {loading && <p>Loading...</p>}

        {tab === 'dashboard' && (
          <>
            <h2>Dashboard Overview</h2>
            <div className="cards">
              <div className="stat-card">
                <h3>Total Engineers</h3>
                <h2>{engineers.length}</h2>
              </div>
              <div className="stat-card">
                <h3>Total Purchase</h3>
                <h2>{money(totalPurchase)}</h2>
              </div>
              <div className="stat-card">
                <h3>Amount Received</h3>
                <h2>{money(totalPaid)}</h2>
              </div>
              <div className="stat-card">
                <h3>Pending Balance</h3>
                <h2>{money(pending)}</h2>
              </div>
            </div>
            <h2>Recent Purchases</h2>
            <PurchaseTable purchases={purchases.slice(0, 5)} />
          </>
        )}

        {tab === 'addEngineer' && (

          <section className="panel balance-report">
            


            <h2>Engineer Registration</h2>
            <form onSubmit={addEngineer} className="data-form">
              <label>Engineer Name *</label>
              <input required value={engineer.name}
                onChange={e => setEngineer({...engineer, name:e.target.value})}
                placeholder="Enter engineer name" />

              <label>Mobile Number</label>
              <input value={engineer.phone}
                onChange={e => setEngineer({...engineer, phone:e.target.value})}
                placeholder="Enter mobile number" />

              <label>Company Name</label>
              <input value={engineer.company}
                onChange={e => setEngineer({...engineer, company:e.target.value})}
                placeholder="Enter company name" />

              <label>Address</label>
              <textarea value={engineer.address}
                onChange={e => setEngineer({...engineer, address:e.target.value})}
                placeholder="Enter address" />

              <button type="submit" disabled={loading}>Save Engineer</button>
            </form>
          </section>
        )}

       


{tab === 'engineerDetails' && selectedEngineer && (
  <section className="panel">
    <h2 style={{ color: 'black' }}>
      {selectedEngineer.name} - Account Statement
    </h2>

    <p>Mobile: {selectedEngineer.phone || '-'}</p>
    <p>Company: {selectedEngineer.company || '-'}</p>

    <h3>Purchase History</h3>

    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Invoice</th>
          <th>Total</th>
          <th>Paid</th>
          <th>Pending</th>
        </tr>
      </thead>
      <tbody>
        {purchases
          .filter(p => Number(p.engineer_id) === Number(selectedEngineer.id))
          .map(p => (
            <tr key={p.id}>
              <td>{p.purchase_date}</td>
              <td>{p.invoice_no}</td>
              <td>₹{Number(p.total_amount).toFixed(2)}</td>
              <td>₹{Number(p.paid_amount || 0).toFixed(2)}</td>
              <td>
                ₹{(Number(p.total_amount) - Number(p.paid_amount || 0)).toFixed(2)}
              </td>
            </tr>
          ))}
      </tbody>
    </table>
        <h3>Payment History</h3>

    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Payment Date</th>
            <th>Invoice No</th>
            <th>Amount</th>
            <th>Payment Mode</th>
            <th>Receipt</th>
            <th>Action</th>
          </tr>
        </thead>

        
<tbody>
  {payments
    .filter(p =>
      Number(p.purchases?.engineer_id) === Number(selectedEngineer.id)
    )
    .map(p => (
      <tr key={p.id}>
        <td>{p.payment_date}</td>
        <td>{p.purchases?.invoice_no || '-'}</td>
        <td>₹{Number(p.amount).toFixed(2)}</td>
        <td>{p.payment_mode || '-'}</td>
        <td>
          <button
            type="button"
            onClick={() => downloadPaymentReceipt(p)}
          >
            Download PDF
          </button>
        </td>
        <td>
          <button
            type="button"
            onClick={() => startEditPayment(p)}
          >
            Edit
          </button>
        </td>
      </tr>
    ))}

  {payments.filter(p =>
    Number(p.purchases?.engineer_id) === Number(selectedEngineer.id)
  ).length === 0 && (
    <tr>
      <td colSpan="6">No payments found.</td>
    </tr>
  )}
</tbody>

      </table>
    </div>

    <button onClick={() => setTab('engineerList')}>
      Back to Engineer List
    </button>
  </section>
)}

   
{tab === 'engineerList' && (
  <section className="panel balance-report">
    <h2>Engineer List ({engineers.length})</h2>

    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Mobile</th>
            <th>Company</th>
            <th>Address</th>
            <th>Action</th>
          </tr>
        </thead>

        <tbody>
          {engineers.map(item => (
            <tr key={item.id}>
              <td>{item.name}</td>
              <td>{item.phone || '-'}</td>
              <td>{item.company || '-'}</td>
              <td>{item.address || '-'}</td>
              <td>
  <button
    type="button"
    onClick={() => {
      setSelectedEngineer(item)
      setTab('engineerDetails')
    }}
    style={{ backgroundColor: '#2563eb', color: 'white' }}
  >
    View Details
  </button>

  <button
    type="button"
    onClick={() => deleteEngineer(item.id)}
    disabled={loading}
    style={{ backgroundColor: '#dc2626', color: 'white' }}
  >
    Delete
  </button>
</td>
            </tr>
          ))}

          {engineers.length === 0 && (
            <tr>
              <td colSpan="5">No engineers added yet.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  </section>
)}

        {tab === 'addPurchase' && (
          <section className="panel balance-report">
            <h2>New Purchase Entry</h2>
            <form onSubmit={addPurchase} className="data-form">
              <label>Select Engineer *</label>
              <select required value={purchase.engineer_id}
                onChange={e => setPurchase({...purchase, engineer_id:e.target.value})}>
                <option value="">Choose Engineer</option>
                {engineers.map(item => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>

              <label>Invoice Number *</label>
              <input required value={purchase.invoice_no}
                onChange={e => setPurchase({...purchase, invoice_no:e.target.value})}
                placeholder="Enter invoice number" />

              <label>Purchase Date</label>
              <input type="date" value={purchase.purchase_date}
                onChange={e => setPurchase({...purchase, purchase_date:e.target.value})} />

              <label>Product Details</label>
              <textarea value={purchase.description}
                onChange={e => setPurchase({...purchase, description:e.target.value})}
                placeholder="Enter product details" />

              <label>Total Amount (₹) *</label>
              <input type="number" min="0.01" step="0.01" required
                value={purchase.total_amount}
                onChange={e => setPurchase({...purchase, total_amount:e.target.value})}
                placeholder="Enter total amount" />

              <label>Paid Amount (₹)</label>
              <input type="number" min="0" step="0.01"
                value={purchase.paid_amount}
                onChange={e => setPurchase({...purchase, paid_amount:e.target.value})}
                placeholder="Enter paid amount" />

              <button type="submit" disabled={loading}>Save Purchase</button>
            </form>
          </section>
        )}

{tab === 'addPayment' && (
  <section className="panel">
   <h2 style={{ color: 'black' }}>
  New Payment Entry / புதிய பணம் பெறுதல்
</h2>

    <form
  onSubmit={editingPayment ? updatePayment : addPayment}
  className="data-form"
>
      {editingPayment ? (
  <>
    <label>Editing Purchase / Invoice</label>
    <input
      type="text"
      value={
        purchases.find(
          p => Number(p.id) === Number(payment.purchase_id)
        )?.invoice_no || 'Selected Invoice'
      }
      disabled
    />
  </>
) : (
  <>
    <label>Select Purchase / Invoice *</label>
    <select
      required
      value={payment.purchase_id}
      onChange={e => setPayment({...payment, purchase_id: e.target.value})}
    >
      <option value="">Choose Invoice</option>
      {purchases
        .filter(p => Number(p.total_amount) > Number(p.paid_amount || 0))
        .map(p => (
          <option key={p.id} value={p.id}>
            {p.invoice_no} — {p.engineers?.name || 'Engineer'} — Pending ₹
            {(Number(p.total_amount) - Number(p.paid_amount || 0)).toFixed(2)}
          </option>
        ))}
    </select>
  </>
)}

      <label>Payment Amount (₹) *</label>
      <input
        type="number"
        min="0.01"
        step="0.01"
        required
        value={payment.amount}
        onChange={e => setPayment({...payment, amount: e.target.value})}
        placeholder="Enter payment amount"
      />

      <label>Payment Date</label>
      <input
        type="date"
        value={payment.payment_date}
        onChange={e => setPayment({...payment, payment_date: e.target.value})}
      />

      <label>Payment Mode</label>
      <select
        value={payment.payment_mode}
        onChange={e => setPayment({...payment, payment_mode: e.target.value})}
      >
        <option value="">Select Mode</option>
        <option value="Cash">Cash</option>
        <option value="UPI">UPI</option>
        <option value="Bank Transfer">Bank Transfer</option>
        <option value="Cheque">Cheque</option>
      </select>

      <label>Notes</label>
      <textarea
        value={payment.notes}
        onChange={e => setPayment({...payment, notes: e.target.value})}
        placeholder="Enter notes"
      />

      <button type="submit" disabled={loading}>
       {editingPayment ? 'Update Payment' : 'Save Payment'}
      </button>
    </form>
  </section>
)}

       
{tab === 'purchaseList' && (
  <section className="panel">
    <h2>Purchase History</h2>

    <label>Select Engineer / Engineer பெயர்</label>

    <select
      value={historyEngineer}
      onChange={e => setHistoryEngineer(e.target.value)}
    >
      <option value="all">All Engineers</option>

      {engineers.map(item => (
        <option key={item.id} value={item.id}>
          {item.name}
        </option>
      ))}
    </select>

    <PurchaseTable
      purchases={
        historyEngineer === 'all'
          ? purchases
          : purchases.filter(
              p => Number(p.engineer_id) === Number(historyEngineer)
            )
      }
    />
  </section>
)}

{tab === 'balanceReport' && (
  <section className="panel">
     <button
  onClick={() => {
    const reportData = engineers.map((eng) => {
      const items = purchases.filter(
        (p) => Number(p.engineer_id) === Number(eng.id)
      )

      const total = items.reduce(
        (sum, p) => sum + Number(p.total_amount || 0), 0
      )

      const paid = items.reduce(
        (sum, p) => sum + Number(p.paid_amount || 0), 0
      )

      return {
        'Engineer Name': eng.name,
        'Total Purchase': total,
        'Total Paid': paid,
        'Pending Balance': total - paid
      }
    })

    const worksheet = XLSX.utils.json_to_sheet(reportData)
    const workbook = XLSX.utils.book_new()

    XLSX.utils.book_append_sheet(workbook, worksheet, 'Pending Balance')
    XLSX.writeFile(workbook, 'KAN-B_Pending_Balance.xlsx')
  }}
>
  📥 Download Excel
</button>

<button
  onClick={() => {
    const reportData = engineers.map((eng) => {
      const items = purchases.filter(
        (p) => Number(p.engineer_id) === Number(eng.id)
      )

      const total = items.reduce(
        (sum, p) => sum + Number(p.total_amount || 0), 0
      )

      const paid = items.reduce(
        (sum, p) => sum + Number(p.paid_amount || 0), 0
      )

      return [
        eng.name,
        `Rs. ${total.toFixed(2)}`,
        `Rs. ${paid.toFixed(2)}`,
        `Rs. ${(total - paid).toFixed(2)}`
      ]
    })

    const doc = new jsPDF()

    doc.setFontSize(18)
    doc.text('KAN-B Doors & Hardware', 14, 18)

    doc.setFontSize(12)
    doc.text('Engineer Pending Balance Report', 14, 27)

    autoTable(doc, {
      startY: 35,
      head: [[
        'Engineer Name',
        'Total Purchase',
        'Total Paid',
        'Pending Balance'
      ]],
      body: reportData
    })

    const totalPending = engineers.reduce((sum, eng) => {
      const items = purchases.filter(
        p => Number(p.engineer_id) === Number(eng.id)
      )

      const total = items.reduce(
        (s, p) => s + Number(p.total_amount || 0), 0
      )

      const paid = items.reduce(
        (s, p) => s + Number(p.paid_amount || 0), 0
      )

      return sum + total - paid
    }, 0)

    const finalY = doc.lastAutoTable?.finalY || 35

    doc.text(
      `Total Pending Balance: Rs. ${totalPending.toFixed(2)}`,
      14,
      finalY + 10
    )

    doc.save('KAN-B_Pending_Balance_Report.pdf')
  }}
>
  📄 Download PDF
</button>

    <h2 style={{ color: '#000000' }}>
  📊 Engineer Pending Balance Report
</h2>

    <table>
      <thead>
        <tr>
          <th>Engineer Name</th>
          <th>Total Purchase</th>
          <th>Total Paid</th>
          <th>Pending Balance</th>
        </tr>
      </thead>

      <tbody>
        {engineers.map((eng) => {
          const engineerPurchases = purchases.filter(
            (p) => Number(p.engineer_id) === Number(eng.id)
          )

          const total = engineerPurchases.reduce(
            (sum, p) => sum + Number(p.total_amount || 0), 0
          )

          const paid = engineerPurchases.reduce(
            (sum, p) => sum + Number(p.paid_amount || 0), 0
          )

          return (
            <tr key={eng.id}>
              <td>{eng.name}</td>
              <td>₹{total.toFixed(2)}</td>
              <td>₹{paid.toFixed(2)}</td>
              <td>₹{(total - paid).toFixed(2)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  </section>
)}

      </main>
    </div>
  )
}

function PurchaseTable({ purchases }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Date</th><th>Invoice</th><th>Engineer</th>
            <th>Total</th><th>Paid</th><th>Balance</th>
          </tr>
        </thead>
        <tbody>
          {purchases.map(p => (
            <tr key={p.id}>
              <td>{p.purchase_date}</td>
              <td>{p.invoice_no}</td>
              <td>{p.engineers?.name || '-'}</td>
              <td>{money(p.total_amount)}</td>
              <td>{money(p.paid_amount)}</td>
              <td>{money(Number(p.total_amount) - Number(p.paid_amount))}</td>
            </tr>
          ))}
          {purchases.length === 0 &&
            <tr><td colSpan="6">No purchase records found.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

export default App



import { useEffect, useState } from 'react'
import { supabase } from './lib/supabase'
import './App.css'
import * as XLSX from 'xlsx'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'

const money = (n) => '₹' + Number(n || 0).toLocaleString('en-IN')

function App() {
  const [session, setSession] = useState(null)
  const [tab, setTab] = useState('dashboard')
  const [engineers, setEngineers] = useState([])
  const [selectedEngineer, setSelectedEngineer] = useState(null)
  const [purchases, setPurchases] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  
const [engineer, setEngineer] = useState({
  name: '',
  phone: '',
  company: '',
  address: ''
})
const [historyEngineer, setHistoryEngineer] = useState('all')

const [purchase, setPurchase] = useState({
  engineer_id: '',
  invoice_no: '',
  purchase_date: new Date().toISOString().slice(0, 10),
  description: '',
  total_amount: '',
  paid_amount: ''
})
const [payments, setPayments] = useState([])
const [payment, setPayment] = useState({
  purchase_id: '',
  amount: '',
  payment_date: new Date().toISOString().slice(0, 10),
  payment_mode: '',
  notes: ''
})
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
    })

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, newSession) => setSession(newSession)
    )

    return () => listener.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session) loadData()
  }, [session])

 
async function loadData() {
  setLoading(true)
  setError('')

  const [engineerResult, purchaseResult, paymentResult] = await Promise.all([
    supabase.from('engineers')
      .select('*')
      .order('id', { ascending: false }),

    supabase.from('purchases')
      .select('*, engineers(name)')
      .order('id', { ascending: false }),

    supabase.from('payments')
      .select('*, purchases(invoice_no, engineer_id, engineers(name))')
      .order('id', { ascending: false })
  ])

  if (engineerResult.error || purchaseResult.error || paymentResult.error) {
    setError(
      engineerResult.error?.message ||
      purchaseResult.error?.message ||
      paymentResult.error?.message
    )
  } else {
    setEngineers(engineerResult.data || [])
    setPurchases(purchaseResult.data || [])
    setPayments(paymentResult.data || [])
  }

  setLoading(false)
}


  async function handleLogin(e) {
    e.preventDefault()
    setLoading(true)
    setError('')

    const { error } = await supabase.auth.signInWithPassword({
      email, password
    })

    if (error) setError(error.message)
    setLoading(false)
  }

  async function addEngineer(e) {
    e.preventDefault()
    setError('')

    const { error } = await supabase.from('engineers').insert([engineer])

    if (error) {
      setError(error.message)
      return
    }

    setEngineer({ name: '', phone: '', company: '', address: '' })
    await loadData()
    setTab('engineerList')
    alert('Engineer added successfully!')
  }

  async function addPurchase(e) {
    e.preventDefault()
    setError('')

    const total = Number(purchase.total_amount)
    const paid = Number(purchase.paid_amount)

    if (!purchase.engineer_id || !purchase.invoice_no || !total ||
        total < 0 || paid < 0 || paid > total) {
      setError('Please check Engineer, Invoice and Amount details.')
      return
    }

    const { error } = await supabase.from('purchases').insert([{
      ...purchase,
      engineer_id: Number(purchase.engineer_id),
      total_amount: total,
      paid_amount: paid
    }])

    if (error) {
      setError(error.message)
      return
    }

    setPurchase({
      engineer_id: '', invoice_no: '',
      purchase_date: new Date().toISOString().slice(0, 10),
      description: '', total_amount: '', paid_amount: ''
    })
    
   await loadData()
setTab('purchaseList')
alert('Purchase saved successfully!')
}

  async function addPayment(e) {
    e.preventDefault()
    setError('')

    const amount = Number(payment.amount)

    const selectedPurchase = purchases.find(
      p => Number(p.id) === Number(payment.purchase_id)
    )

    if (!selectedPurchase || !amount || amount <= 0) {
      setError('Please select a purchase and enter a valid amount.')
      return
    }

    const oldPaid = Number(selectedPurchase.paid_amount || 0)
    const total = Number(selectedPurchase.total_amount || 0)

    if (oldPaid + amount > total) {
      setError('Payment amount exceeds pending balance.')
      return
    }

    setLoading(true)

    const { error: updateError } = await supabase
      .from('purchases')
      .update({ paid_amount: oldPaid + amount })
      .eq('id', Number(payment.purchase_id))

    if (updateError) {
      setError(updateError.message)
      setLoading(false)
      return
    }

    const { error: insertError } = await supabase
      .from('payments')
      .insert([{
        purchase_id: Number(payment.purchase_id),
        amount: amount,
        payment_date: payment.payment_date,
        payment_mode: payment.payment_mode,
        notes: payment.notes
      }])

    if (insertError) {
      await supabase
        .from('purchases')
        .update({ paid_amount: oldPaid })
        .eq('id', Number(payment.purchase_id))

      setError(insertError.message)
      setLoading(false)
      return
    }

    setPayment({
      purchase_id: '',
      amount: '',
      payment_date: new Date().toISOString().slice(0, 10),
      payment_mode: '',
      notes: ''
    })

    await loadData()
    setLoading(false)
    alert('Payment saved successfully!')
  }

function downloadPaymentReceipt(paymentItem) {
  const purchaseItem = purchases.find(
    p => Number(p.id) === Number(paymentItem.purchase_id)
  )

  if (!purchaseItem) {
    alert('Purchase details not found!')
    return
  }

  const engineerName =
    purchaseItem.engineers?.name || 'Engineer'

  const doc = new jsPDF()

  doc.setFontSize(20)
  doc.text('KAN-B DOORS & HARDWARE', 105, 20, {
    align: 'center'
  })

  doc.setFontSize(16)
  doc.text('PAYMENT RECEIPT', 105, 32, {
    align: 'center'
  })

  doc.setFontSize(11)

  doc.text(`Receipt No: ${paymentItem.id}`, 15, 48)
  doc.text(`Date: ${paymentItem.payment_date}`, 15, 58)
  doc.text(`Engineer: ${engineerName}`, 15, 68)
  doc.text(`Invoice No: ${purchaseItem.invoice_no}`, 15, 78)

  doc.text(
    `Payment Mode: ${paymentItem.payment_mode || '-'}`,
    15, 88
  )

  doc.setFontSize(15)
  doc.text(
    `Amount Received: Rs. ${Number(paymentItem.amount).toFixed(2)}`,
    15, 108
  )

  doc.setFontSize(11)

  doc.text(
    `Total Purchase: Rs. ${Number(purchaseItem.total_amount).toFixed(2)}`,
    15, 123
  )

  doc.text(
    `Total Paid: Rs. ${Number(purchaseItem.paid_amount || 0).toFixed(2)}`,
    15, 133
  )

  const balance =
    Number(purchaseItem.total_amount) -
    Number(purchaseItem.paid_amount || 0)

  doc.text(
    `Pending Balance: Rs. ${balance.toFixed(2)}`,
    15, 143
  )

  doc.text('Thank you for your payment!', 105, 165, {
    align: 'center'
  })

  doc.save(`KAN-B_Receipt_${paymentItem.id}.pdf`)
}


    


async function deleteEngineer(id) {
  const confirmDelete = window.confirm(
    'Are you sure you want to delete this engineer?'
  )

  if (!confirmDelete) return

  setLoading(true)
  setError('')

  // Check whether this engineer has purchases
  const { count, error: checkError } = await supabase
    .from('purchases')
    .select('id', { count: 'exact', head: true })
    .eq('engineer_id', id)

  if (checkError) {
    setError(checkError.message)
    setLoading(false)
    return
  }

  if (count > 0) {
    alert('Cannot delete! This engineer has purchase history.')
    setLoading(false)
    return
  }

  const { error } = await supabase
    .from('engineers')
    .delete()
    .eq('id', id)

  if (error) {
    setError(error.message)
    setLoading(false)
    return
  }

  await loadData()
  setLoading(false)
  alert('Engineer deleted successfully!')
}

  async function logout() {
    await supabase.auth.signOut()
    setTab('dashboard')
  }

  const totalPurchase = purchases.reduce(
    (sum, p) => sum + Number(p.total_amount || 0), 0
  )
  const totalPaid = purchases.reduce(
    (sum, p) => sum + Number(p.paid_amount || 0), 0
  )
  const pending = totalPurchase - totalPaid

  if (!session) {
    return (
      <div className="login-page">
        <div className="login-card">
          <h1>KAN-B</h1>
          <p className="subtitle">Doors & Hardware</p>
          <h2>Admin Login</h2>
          <p>Purchase Management System</p>

          <form onSubmit={handleLogin}>
            <label>Email Address</label>
            <input type="email" value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Enter admin email" required />

            <label>Password</label>
            <input type="password" value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Enter password" required />

            {error && <p className="error">{error}</p>}
            <button disabled={loading}>
              {loading ? 'Please wait...' : 'LOGIN'}
            </button>
          </form>
          <p className="footer">© KAN-B Doors & Hardware</p>
        </div>
      </div>
    )
  }

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <h2>KAN-B</h2>
        <p className="side-subtitle">Doors & Hardware</p>

        <button onClick={() => setTab('dashboard')}>🏠 Dashboard</button>
        <button onClick={() => setTab('addEngineer')}>➕ Add Engineer</button>
        <button onClick={() => setTab('engineerList')}>👥 Engineer List</button>
        <button onClick={() => setTab('addPurchase')}>🧾 Add Purchase</button>
        <button onClick={() => setTab('addPayment')}>
  💰 Add Payment
</button>
        <button onClick={() => setTab('purchaseList')}>📋 Purchase History</button>
        <button onClick={() => setTab('balanceReport')}>
  📊 Pending Balance Report
</button>
        <button className="logout" onClick={logout}>Logout</button>
      </aside>

      <main className="main-content">
        <header className="page-header">
          <div>
            <h1>KAN-B Purchase Management</h1>
            <p>Welcome, ADMIN</p>
          </div>
          <button className="refresh" onClick={loadData}>↻ Refresh</button>
        </header>

        {error && <div className="error-box">{error}</div>}
        {loading && <p>Loading...</p>}

        {tab === 'dashboard' && (
          <>
            <h2>Dashboard Overview</h2>
            <div className="cards">
              <div className="stat-card">
                <h3>Total Engineers</h3>
                <h2>{engineers.length}</h2>
              </div>
              <div className="stat-card">
                <h3>Total Purchase</h3>
                <h2>{money(totalPurchase)}</h2>
              </div>
              <div className="stat-card">
                <h3>Amount Received</h3>
                <h2>{money(totalPaid)}</h2>
              </div>
              <div className="stat-card">
                <h3>Pending Balance</h3>
                <h2>{money(pending)}</h2>
              </div>
            </div>
            <h2>Recent Purchases</h2>
            <PurchaseTable purchases={purchases.slice(0, 5)} />
          </>
        )}

        {tab === 'addEngineer' && (

          <section className="panel balance-report">
            


            <h2>Engineer Registration</h2>
            <form onSubmit={addEngineer} className="data-form">
              <label>Engineer Name *</label>
              <input required value={engineer.name}
                onChange={e => setEngineer({...engineer, name:e.target.value})}
                placeholder="Enter engineer name" />

              <label>Mobile Number</label>
              <input value={engineer.phone}
                onChange={e => setEngineer({...engineer, phone:e.target.value})}
                placeholder="Enter mobile number" />

              <label>Company Name</label>
              <input value={engineer.company}
                onChange={e => setEngineer({...engineer, company:e.target.value})}
                placeholder="Enter company name" />

              <label>Address</label>
              <textarea value={engineer.address}
                onChange={e => setEngineer({...engineer, address:e.target.value})}
                placeholder="Enter address" />

              <button type="submit" disabled={loading}>Save Engineer</button>
            </form>
          </section>
        )}

       


{tab === 'engineerDetails' && selectedEngineer && (
  <section className="panel">
    <h2 style={{ color: 'black' }}>
      {selectedEngineer.name} - Account Statement
    </h2>

    <p>Mobile: {selectedEngineer.phone || '-'}</p>
    <p>Company: {selectedEngineer.company || '-'}</p>

    <h3>Purchase History</h3>

    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th>Invoice</th>
          <th>Total</th>
          <th>Paid</th>
          <th>Pending</th>
        </tr>
      </thead>
      <tbody>
        {purchases
          .filter(p => Number(p.engineer_id) === Number(selectedEngineer.id))
          .map(p => (
            <tr key={p.id}>
              <td>{p.purchase_date}</td>
              <td>{p.invoice_no}</td>
              <td>₹{Number(p.total_amount).toFixed(2)}</td>
              <td>₹{Number(p.paid_amount || 0).toFixed(2)}</td>
              <td>
                ₹{(Number(p.total_amount) - Number(p.paid_amount || 0)).toFixed(2)}
              </td>
            </tr>
          ))}
      </tbody>
    </table>
        <h3>Payment History</h3>

    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Payment Date</th>
            <th>Invoice No</th>
            <th>Amount</th>
            <th>Payment Mode</th>
          </tr>
        </thead>

        
<tbody>
  {payments
    .filter(p =>
      Number(p.purchases?.engineer_id) === Number(selectedEngineer.id)
    )
    .map(p => (
      <tr key={p.id}>
        <td>{p.payment_date}</td>
        <td>{p.purchases?.invoice_no || '-'}</td>
        <td>₹{Number(p.amount).toFixed(2)}</td>
        <td>{p.payment_mode || '-'}</td>
        <th>Receipt</th>
        <td>
          <button
            onClick={() => downloadPaymentReceipt(p)}
            style={{
              backgroundColor: '#2563eb',
              color: 'white'
            }}
          >
            Download PDF
          </button>
        </td>
      </tr>
    ))}

  {payments.filter(p =>
    Number(p.purchases?.engineer_id) === Number(selectedEngineer.id)
  ).length === 0 && (
    <tr>
      <td colSpan="5">No payments found.</td>
    </tr>
  )}
</tbody>

      </table>
    </div>

    <button onClick={() => setTab('engineerList')}>
      Back to Engineer List
    </button>
  </section>
)}

   
{tab === 'engineerList' && (
  <section className="panel balance-report">
    <h2>Engineer List ({engineers.length})</h2>

    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Mobile</th>
            <th>Company</th>
            <th>Address</th>
            <th>Action</th>
          </tr>
        </thead>

        <tbody>
          {engineers.map(item => (
            <tr key={item.id}>
              <td>{item.name}</td>
              <td>{item.phone || '-'}</td>
              <td>{item.company || '-'}</td>
              <td>{item.address || '-'}</td>
              <td>
  <button
    type="button"
    onClick={() => {
      setSelectedEngineer(item)
      setTab('engineerDetails')
    }}
    style={{ backgroundColor: '#2563eb', color: 'white' }}
  >
    View Details
  </button>

  <button
    type="button"
    onClick={() => deleteEngineer(item.id)}
    disabled={loading}
    style={{ backgroundColor: '#dc2626', color: 'white' }}
  >
    Delete
  </button>
</td>
            </tr>
          ))}

          {engineers.length === 0 && (
            <tr>
              <td colSpan="5">No engineers added yet.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  </section>
)}

        {tab === 'addPurchase' && (
          <section className="panel balance-report">
            <h2>New Purchase Entry</h2>
            <form onSubmit={addPurchase} className="data-form">
              <label>Select Engineer *</label>
              <select required value={purchase.engineer_id}
                onChange={e => setPurchase({...purchase, engineer_id:e.target.value})}>
                <option value="">Choose Engineer</option>
                {engineers.map(item => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>

              <label>Invoice Number *</label>
              <input required value={purchase.invoice_no}
                onChange={e => setPurchase({...purchase, invoice_no:e.target.value})}
                placeholder="Enter invoice number" />

              <label>Purchase Date</label>
              <input type="date" value={purchase.purchase_date}
                onChange={e => setPurchase({...purchase, purchase_date:e.target.value})} />

              <label>Product Details</label>
              <textarea value={purchase.description}
                onChange={e => setPurchase({...purchase, description:e.target.value})}
                placeholder="Enter product details" />

              <label>Total Amount (₹) *</label>
              <input type="number" min="0.01" step="0.01" required
                value={purchase.total_amount}
                onChange={e => setPurchase({...purchase, total_amount:e.target.value})}
                placeholder="Enter total amount" />

              <label>Paid Amount (₹)</label>
              <input type="number" min="0" step="0.01"
                value={purchase.paid_amount}
                onChange={e => setPurchase({...purchase, paid_amount:e.target.value})}
                placeholder="Enter paid amount" />

              <button type="submit" disabled={loading}>Save Purchase</button>
            </form>
          </section>
        )}

{tab === 'addPayment' && (
  <section className="panel">
   <h2 style={{ color: 'black' }}>
  New Payment Entry / புதிய பணம் பெறுதல்
</h2>

    <form onSubmit={addPayment} className="data-form">
      <label>Select Purchase / Invoice *</label>
      <select
        required
        value={payment.purchase_id}
        onChange={e => setPayment({...payment, purchase_id: e.target.value})}
      >
        <option value="">Choose Invoice</option>
        {purchases
          .filter(p => Number(p.total_amount) > Number(p.paid_amount || 0))
          .map(p => (
            <option key={p.id} value={p.id}>
              {p.invoice_no} — {p.engineers?.name || 'Engineer'} — Pending ₹
              {(Number(p.total_amount) - Number(p.paid_amount || 0)).toFixed(2)}
            </option>
          ))}
      </select>

      <label>Payment Amount (₹) *</label>
      <input
        type="number"
        min="0.01"
        step="0.01"
        required
        value={payment.amount}
        onChange={e => setPayment({...payment, amount: e.target.value})}
        placeholder="Enter payment amount"
      />

      <label>Payment Date</label>
      <input
        type="date"
        value={payment.payment_date}
        onChange={e => setPayment({...payment, payment_date: e.target.value})}
      />

      <label>Payment Mode</label>
      <select
        value={payment.payment_mode}
        onChange={e => setPayment({...payment, payment_mode: e.target.value})}
      >
        <option value="">Select Mode</option>
        <option value="Cash">Cash</option>
        <option value="UPI">UPI</option>
        <option value="Bank Transfer">Bank Transfer</option>
        <option value="Cheque">Cheque</option>
      </select>

      <label>Notes</label>
      <textarea
        value={payment.notes}
        onChange={e => setPayment({...payment, notes: e.target.value})}
        placeholder="Enter notes"
      />

      <button type="submit" disabled={loading}>
        Save Payment
      </button>
    </form>
  </section>
)}

       
{tab === 'purchaseList' && (
  <section className="panel">
    <h2>Purchase History</h2>

    <label>Select Engineer / Engineer பெயர்</label>

    <select
      value={historyEngineer}
      onChange={e => setHistoryEngineer(e.target.value)}
    >
      <option value="all">All Engineers</option>

      {engineers.map(item => (
        <option key={item.id} value={item.id}>
          {item.name}
        </option>
      ))}
    </select>

    <PurchaseTable
      purchases={
        historyEngineer === 'all'
          ? purchases
          : purchases.filter(
              p => Number(p.engineer_id) === Number(historyEngineer)
            )
      }
    />
  </section>
)}

{tab === 'balanceReport' && (
  <section className="panel">
     <button
  onClick={() => {
    const reportData = engineers.map((eng) => {
      const items = purchases.filter(
        (p) => Number(p.engineer_id) === Number(eng.id)
      )

      const total = items.reduce(
        (sum, p) => sum + Number(p.total_amount || 0), 0
      )

      const paid = items.reduce(
        (sum, p) => sum + Number(p.paid_amount || 0), 0
      )

      return {
        'Engineer Name': eng.name,
        'Total Purchase': total,
        'Total Paid': paid,
        'Pending Balance': total - paid
      }
    })

    const worksheet = XLSX.utils.json_to_sheet(reportData)
    const workbook = XLSX.utils.book_new()

    XLSX.utils.book_append_sheet(workbook, worksheet, 'Pending Balance')
    XLSX.writeFile(workbook, 'KAN-B_Pending_Balance.xlsx')
  }}
>
  📥 Download Excel
</button>

<button
  onClick={() => {
    const reportData = engineers.map((eng) => {
      const items = purchases.filter(
        (p) => Number(p.engineer_id) === Number(eng.id)
      )

      const total = items.reduce(
        (sum, p) => sum + Number(p.total_amount || 0), 0
      )

      const paid = items.reduce(
        (sum, p) => sum + Number(p.paid_amount || 0), 0
      )

      return [
        eng.name,
        `Rs. ${total.toFixed(2)}`,
        `Rs. ${paid.toFixed(2)}`,
        `Rs. ${(total - paid).toFixed(2)}`
      ]
    })

    const doc = new jsPDF()

    doc.setFontSize(18)
    doc.text('KAN-B Doors & Hardware', 14, 18)

    doc.setFontSize(12)
    doc.text('Engineer Pending Balance Report', 14, 27)

    autoTable(doc, {
      startY: 35,
      head: [[
        'Engineer Name',
        'Total Purchase',
        'Total Paid',
        'Pending Balance'
      ]],
      body: reportData
    })

    const totalPending = engineers.reduce((sum, eng) => {
      const items = purchases.filter(
        p => Number(p.engineer_id) === Number(eng.id)
      )

      const total = items.reduce(
        (s, p) => s + Number(p.total_amount || 0), 0
      )

      const paid = items.reduce(
        (s, p) => s + Number(p.paid_amount || 0), 0
      )

      return sum + total - paid
    }, 0)

    const finalY = doc.lastAutoTable?.finalY || 35

    doc.text(
      `Total Pending Balance: Rs. ${totalPending.toFixed(2)}`,
      14,
      finalY + 10
    )

    doc.save('KAN-B_Pending_Balance_Report.pdf')
  }}
>
  📄 Download PDF
</button>

    <h2 style={{ color: '#000000' }}>
  📊 Engineer Pending Balance Report
</h2>

    <table>
      <thead>
        <tr>
          <th>Engineer Name</th>
          <th>Total Purchase</th>
          <th>Total Paid</th>
          <th>Pending Balance</th>
        </tr>
      </thead>

      <tbody>
        {engineers.map((eng) => {
          const engineerPurchases = purchases.filter(
            (p) => Number(p.engineer_id) === Number(eng.id)
          )

          const total = engineerPurchases.reduce(
            (sum, p) => sum + Number(p.total_amount || 0), 0
          )

          const paid = engineerPurchases.reduce(
            (sum, p) => sum + Number(p.paid_amount || 0), 0
          )

          return (
            <tr key={eng.id}>
              <td>{eng.name}</td>
              <td>₹{total.toFixed(2)}</td>
              <td>₹{paid.toFixed(2)}</td>
              <td>₹{(total - paid).toFixed(2)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  </section>
)}

      </main>
    </div>
  )
}

function PurchaseTable({ purchases }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Date</th><th>Invoice</th><th>Engineer</th>
            <th>Total</th><th>Paid</th><th>Balance</th>
          </tr>
        </thead>
        <tbody>
          {purchases.map(p => (
            <tr key={p.id}>
              <td>{p.purchase_date}</td>
              <td>{p.invoice_no}</td>
              <td>{p.engineers?.name || '-'}</td>
              <td>{money(p.total_amount)}</td>
              <td>{money(p.paid_amount)}</td>
              <td>{money(Number(p.total_amount) - Number(p.paid_amount))}</td>
            </tr>
          ))}
          {purchases.length === 0 &&
            <tr><td colSpan="6">No purchase records found.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

export default App

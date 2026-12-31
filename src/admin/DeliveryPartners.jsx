import React, { useState, useEffect } from 'react';
import { API_BASE_URL } from '../config';
import { Search, MapPin, Star, Calendar, X, Clock, CheckCircle, ShieldAlert, Wallet, Banknote } from 'lucide-react';
import DatePicker from 'react-datepicker';
import 'react-datepicker/dist/react-datepicker.css';

function DeliveryPartners() {
  const [partners, setPartners] = useState([]);
  const [blacklistedPartners, setBlacklistedPartners] = useState([]);
  const [hubs, setHubs] = useState([]);
  const [loading, setLoading] = useState(true);

  const [hubFilter, setHubFilter] = useState('');
  const [dateRange, setDateRange] = useState([null, null]);
  const [startDate, endDate] = dateRange;
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedPartner, setSelectedPartner] = useState(null);

  useEffect(() => {
    fetchHubs();
  }, []);

  useEffect(() => {
    fetchPerformance();
  }, [hubFilter, startDate, endDate]);

  const fetchHubs = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/hubs`);
      const data = await response.json();
      setHubs(data);
    } catch (error) {
      console.error("Error fetching hubs:", error);
    }
  };

  const fetchPerformance = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (hubFilter) params.append('hub_id', hubFilter);
      if (startDate) {
        const startStr = startDate.toLocaleDateString('en-CA');
        params.append('start_date', startStr);
        const endStr = endDate ? endDate.toLocaleDateString('en-CA') : startStr;
        params.append('end_date', endStr);
      }

      const [activeRes, blacklistedRes] = await Promise.all([
        fetch(`${API_BASE_URL}/api/admin/delivery-partners/performance?is_deleted=0&${params.toString()}`),
        fetch(`${API_BASE_URL}/api/admin/delivery-partners/performance?is_deleted=1&${params.toString()}`)
      ]);

      if (activeRes.ok) {
        const activeData = await activeRes.json();
        setPartners(activeData);
        setSelectedPartner(prev => {
          if (!prev) return null;
          return activeData.find(p => p.id === prev.id) || prev;
        });
      }
      if (blacklistedRes.ok) {
        const blacklistedData = await blacklistedRes.json();
        setBlacklistedPartners(blacklistedData);
        setSelectedPartner(prev => {
          if (!prev) return null;
          return blacklistedData.find(p => p.id === prev.id) || prev;
        });
      }
    } catch (error) {
      console.error("Error fetching performance:", error);
    } finally {
      setLoading(false);
    }
  };

  const toggleStatus = async (id) => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/delivery-personnel/${id}/toggle-status`, {
        method: 'PATCH'
      });
      if (response.ok) {
        fetchPerformance();
      }
    } catch (error) {
      console.error("Error toggling status:", error);
    }
  };

  const deletePartner = async (id) => {
    if (window.confirm('Are you sure you want to permanently delete this delivery partner? They will be moved to the Blacklisted Delivery Partners list.')) {
      try {
        const response = await fetch(`${API_BASE_URL}/api/admin/delivery-personnel/${id}`, {
          method: 'DELETE'
        });
        if (response.ok) {
          fetchPerformance();
          if (selectedPartner && selectedPartner.id === id) {
            setSelectedPartner(null);
          }
        }
      } catch (error) {
        console.error("Error deleting partner:", error);
      }
    }
  };

  const clearPayment = async (dpId, dpName, amount) => {
    if (window.confirm(`Are you sure you want to clear pending cash payment of ₹${amount.toFixed(2)} from ${dpName}? This will reset both Admin cash to collect and Delivery Partner wallet balance to ₹0.`)) {
      try {
        const response = await fetch(`${API_BASE_URL}/api/admin/delivery-personnel/${dpId}/clear-payment`, {
          method: 'POST'
        });
        if (response.ok) {
          alert(`Pending cash payment of ₹${amount.toFixed(2)} for ${dpName} cleared successfully!`);
          fetchPerformance();
          if (selectedPartner && selectedPartner.id === dpId) {
            setSelectedPartner(prev => prev ? { ...prev, cash_to_collect: 0 } : null);
          }
        } else {
          alert("Failed to clear payment.");
        }
      } catch (error) {
        console.error("Error clearing payment:", error);
        alert("Network error clearing payment.");
      }
    }
  };

  const markOrderDelivered = async (orderId, partnerName) => {
    if (!window.confirm(`Mark Order #${orderId} as Delivered for ${partnerName}?\n\nThis bypasses the customer PIN check, frees the partner, and automatically assigns the next queued hub order (if any).`)) {
      return;
    }
    try {
      const response = await fetch(`${API_BASE_URL}/api/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'Delivered', admin_override: true })
      });
      if (response.ok) {
        const data = await response.json();
        const extra = data.reassigned_order_id
          ? `\n\nQueued order #${data.reassigned_order_id} has been auto-assigned to ${partnerName}.`
          : `\n\n${partnerName} is now free for new deliveries.`;
        alert(`Order #${orderId} marked as Delivered.${extra}`);
        await fetchPerformance();
        window.dispatchEvent(new Event('adminDataRefresh'));
      } else {
        const err = await response.json().catch(() => ({}));
        alert(err.detail || "Failed to mark order as delivered.");
      }
    } catch (error) {
      console.error("Error marking order as delivered:", error);
      alert("Network error marking order as delivered.");
    }
  };

  const filteredPartners = partners.filter(dp => 
    dp.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    dp.phone.includes(searchQuery)
  );

  const filteredBlacklistedPartners = blacklistedPartners.filter(dp => 
    dp.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    dp.phone.includes(searchQuery)
  );

  return (
    <div className="admin-content" style={{ padding: '20px', backgroundColor: '#f8fafc', minHeight: '100vh' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '10px' }}>
        <h2 style={{ margin: 0, color: '#0f172a' }}>Delivery Partners</h2>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative' }}>
            <Search size={16} color="#64748b" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
            <input 
              type="text" 
              placeholder="Search by name or phone..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ padding: '8px 8px 8px 32px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px', width: '220px' }}
            />
          </div>
          <select 
            value={hubFilter}
            onChange={(e) => setHubFilter(e.target.value)}
            style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '14px' }}
          >
            <option value="">All Hubs</option>
            {hubs.map(h => (
              <option key={h.id} value={h.id}>{h.name}</option>
            ))}
          </select>
          <DatePicker
            selectsRange={true}
            startDate={startDate}
            endDate={endDate}
            onChange={(update) => {
              setDateRange(update);
            }}
            isClearable={true}
            placeholderText="Filter by Date (Single or Range)"
            className="custom-date-picker"
          />
          <style>{`
            .custom-date-picker {
              padding: 8px;
              border-radius: 6px;
              border: 1px solid #cbd5e1;
              font-size: 14px;
              width: 240px;
            }
          `}</style>
        </div>
      </div>

      {loading ? (
        <div style={{ textAlign: 'center', padding: '40px' }}>Loading performance data...</div>
      ) : (
        <>
          {/* Active Delivery Partners Table */}
          <div style={{ backgroundColor: 'white', borderRadius: '8px', border: '1px solid #e2e8f0', overflow: 'hidden', marginBottom: '32px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead style={{ backgroundColor: '#f1f5f9' }}>
                <tr>
                  <th style={{ padding: '12px', textAlign: 'left', borderBottom: '1px solid #e2e8f0', fontSize: '13px', color: '#475569' }}>Partner Details</th>
                  <th style={{ padding: '12px', textAlign: 'left', borderBottom: '1px solid #e2e8f0', fontSize: '13px', color: '#475569' }}>Hub</th>
                  <th style={{ padding: '12px', textAlign: 'left', borderBottom: '1px solid #e2e8f0', fontSize: '13px', color: '#475569' }}>Status</th>
                  <th style={{ padding: '12px', textAlign: 'center', borderBottom: '1px solid #e2e8f0', fontSize: '13px', color: '#475569' }}>Delivered Orders</th>
                  <th style={{ padding: '12px', textAlign: 'center', borderBottom: '1px solid #e2e8f0', fontSize: '13px', color: '#475569' }}>Cash to Collect</th>
                  <th style={{ padding: '12px', textAlign: 'center', borderBottom: '1px solid #e2e8f0', fontSize: '13px', color: '#475569' }}>Overall Rating</th>
                  <th style={{ padding: '12px', textAlign: 'right', borderBottom: '1px solid #e2e8f0', fontSize: '13px', color: '#475569' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredPartners.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>No active delivery partners found.</td>
                  </tr>
                ) : (
                  filteredPartners.map(dp => (
                    <tr key={dp.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <td style={{ padding: '12px' }}>
                        <div style={{ fontWeight: 'bold', color: '#0f172a', fontSize: '14px' }}>{dp.name}</div>
                        <div style={{ color: '#64748b', fontSize: '13px' }}>{dp.phone}</div>
                      </td>
                      <td style={{ padding: '12px', fontSize: '14px', color: '#334155' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <MapPin size={14} color="#64748b" /> {dp.hub_name}
                        </div>
                      </td>
                      <td style={{ padding: '12px' }}>
                        {dp.status === 'Busy' ? (
                          <span style={{ backgroundColor: '#fef08a', color: '#854d0e', padding: '4px 8px', borderRadius: '4px', fontSize: '12px', fontWeight: 'bold' }}>Busy (Active Order)</span>
                        ) : (
                          <span style={{ backgroundColor: '#bbf7d0', color: '#166534', padding: '4px 8px', borderRadius: '4px', fontSize: '12px', fontWeight: 'bold' }}>Free</span>
                        )}
                      </td>
                      <td style={{ padding: '12px', textAlign: 'center', fontSize: '16px', fontWeight: 'bold', color: '#0f172a' }}>
                        {dp.delivered_count}
                      </td>
                      <td style={{ padding: '12px', textAlign: 'center' }}>
                        {(dp.cash_to_collect || 0) > 0 ? (
                          <span style={{ backgroundColor: '#fef3c7', color: '#b45309', padding: '6px 12px', borderRadius: '16px', fontSize: '14px', fontWeight: '800', border: '1px solid #fcd34d', display: 'inline-block' }}>
                            ₹{dp.cash_to_collect.toFixed(2)}
                          </span>
                        ) : (
                          <span style={{ backgroundColor: '#dcfce7', color: '#15803d', padding: '4px 10px', borderRadius: '16px', fontSize: '13px', fontWeight: '700', border: '1px solid #86efac', display: 'inline-block' }}>
                            ₹0.00 (Cleared)
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '12px', textAlign: 'center' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#fff7ed', padding: '4px 8px', borderRadius: '4px', border: '1px solid #ffedd5' }}>
                          <Star size={14} fill="#ea580c" color="#ea580c" />
                          <span style={{ fontWeight: 'bold', color: '#ea580c', fontSize: '13px' }}>{dp.rating ? parseFloat(dp.rating).toFixed(1) : 'N/A'}</span>
                          <span style={{ fontSize: '11px', color: '#9a3412' }}>({dp.total_ratings})</span>
                        </div>
                      </td>
                      <td style={{ padding: '12px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', alignItems: 'center' }}>
                          {(dp.cash_to_collect || 0) > 0 && (
                            <button 
                              onClick={() => clearPayment(dp.id, dp.name, dp.cash_to_collect)}
                              style={{ padding: '6px 12px', backgroundColor: '#16a34a', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
                            >
                              Clear Payment
                            </button>
                          )}
                          <button 
                            onClick={() => toggleStatus(dp.id)}
                            style={{ padding: '6px 12px', backgroundColor: dp.is_disabled ? '#22c55e' : '#f59e0b', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
                          >
                            {dp.is_disabled ? 'Enable' : 'Disable'}
                          </button>
                          <button 
                            onClick={() => deletePartner(dp.id)}
                            style={{ padding: '6px 12px', backgroundColor: '#ef4444', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
                          >
                            Delete
                          </button>
                          <button 
                            onClick={() => setSelectedPartner(dp)}
                            style={{ padding: '6px 12px', backgroundColor: '#0284c7', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
                          >
                            View Details
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Blacklisted Delivery Partners Section */}
          <div style={{ marginTop: '24px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, color: '#991b1b', fontSize: '18px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <ShieldAlert size={22} color="#ef4444" /> Blacklisted Delivery Partners
              </h3>
              <span style={{ backgroundColor: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca', padding: '2px 8px', borderRadius: '12px', fontSize: '12px', fontWeight: 'bold' }}>
                {filteredBlacklistedPartners.length}
              </span>
            </div>
            <div style={{ backgroundColor: 'white', borderRadius: '8px', border: '1px solid #e2e8f0', overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead style={{ backgroundColor: '#fef2f2' }}>
                  <tr>
                    <th style={{ padding: '12px', textAlign: 'left', borderBottom: '1px solid #fecaca', fontSize: '13px', color: '#991b1b' }}>Partner Details</th>
                    <th style={{ padding: '12px', textAlign: 'left', borderBottom: '1px solid #fecaca', fontSize: '13px', color: '#991b1b' }}>Hub</th>
                    <th style={{ padding: '12px', textAlign: 'left', borderBottom: '1px solid #fecaca', fontSize: '13px', color: '#991b1b' }}>Status</th>
                    <th style={{ padding: '12px', textAlign: 'center', borderBottom: '1px solid #fecaca', fontSize: '13px', color: '#991b1b' }}>Delivered Orders</th>
                    <th style={{ padding: '12px', textAlign: 'center', borderBottom: '1px solid #fecaca', fontSize: '13px', color: '#991b1b' }}>Overall Rating</th>
                    <th style={{ padding: '12px', textAlign: 'right', borderBottom: '1px solid #fecaca', fontSize: '13px', color: '#991b1b' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBlacklistedPartners.length === 0 ? (
                    <tr>
                      <td colSpan="6" style={{ padding: '24px', textAlign: 'center', color: '#64748b' }}>No blacklisted delivery partners found.</td>
                    </tr>
                  ) : (
                    filteredBlacklistedPartners.map(dp => (
                      <tr key={dp.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                        <td style={{ padding: '12px' }}>
                          <div style={{ fontWeight: 'bold', color: '#0f172a', fontSize: '14px' }}>{dp.name}</div>
                          <div style={{ color: '#64748b', fontSize: '13px' }}>{dp.phone}</div>
                        </td>
                        <td style={{ padding: '12px', fontSize: '14px', color: '#334155' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <MapPin size={14} color="#64748b" /> {dp.hub_name}
                          </div>
                        </td>
                        <td style={{ padding: '12px' }}>
                          <span style={{ backgroundColor: '#fef2f2', color: '#991b1b', padding: '4px 8px', borderRadius: '4px', fontSize: '12px', fontWeight: 'bold', border: '1px solid #fecaca' }}>
                            Blacklisted
                          </span>
                        </td>
                        <td style={{ padding: '12px', textAlign: 'center', fontSize: '16px', fontWeight: 'bold', color: '#0f172a' }}>
                          {dp.delivered_count}
                        </td>
                        <td style={{ padding: '12px', textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', backgroundColor: '#fff7ed', padding: '4px 8px', borderRadius: '4px', border: '1px solid #ffedd5' }}>
                            <Star size={14} fill="#ea580c" color="#ea580c" />
                            <span style={{ fontWeight: 'bold', color: '#ea580c', fontSize: '13px' }}>{dp.rating ? parseFloat(dp.rating).toFixed(1) : 'N/A'}</span>
                            <span style={{ fontSize: '11px', color: '#9a3412' }}>({dp.total_ratings})</span>
                          </div>
                        </td>
                        <td style={{ padding: '12px', textAlign: 'right' }}>
                          <button 
                            onClick={() => setSelectedPartner(dp)}
                            style={{ padding: '6px 12px', backgroundColor: '#0284c7', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
                          >
                            View Details
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {selectedPartner && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
          <div style={{ backgroundColor: 'white', padding: '24px', borderRadius: '8px', width: '600px', maxWidth: '90%', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px', borderBottom: '1px solid #e2e8f0', paddingBottom: '16px' }}>
              <div>
                <h2 style={{ margin: '0 0 8px 0', color: '#0f172a' }}>{selectedPartner.name}</h2>
                <div style={{ display: 'flex', gap: '16px', color: '#64748b', fontSize: '13px' }}>
                  <span>{selectedPartner.phone}</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}><MapPin size={14} /> {selectedPartner.hub_name}</span>
                </div>
              </div>
              <button 
                onClick={() => setSelectedPartner(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px' }}
              >
                <X size={24} color="#64748b" />
              </button>
            </div>

            {/* Cash to Collect Summary Box */}
            <div style={{
              backgroundColor: (selectedPartner.cash_to_collect || 0) > 0 ? '#fff7ed' : '#f0fdf4',
              border: (selectedPartner.cash_to_collect || 0) > 0 ? '1px solid #ffedd5' : '1px solid #bbf7d0',
              borderRadius: '8px',
              padding: '16px',
              marginBottom: '24px',
              display: 'flex',
              justify: 'space-between',
              alignItems: 'center'
            }}>
              <div>
                <div style={{ fontSize: '12px', fontWeight: 'bold', color: (selectedPartner.cash_to_collect || 0) > 0 ? '#c2410c' : '#15803d', textTransform: 'uppercase' }}>
                  Cash to be Collected (Pending COD)
                </div>
                <div style={{ fontSize: '24px', fontWeight: '900', color: (selectedPartner.cash_to_collect || 0) > 0 ? '#9a3412' : '#166534', marginTop: '4px' }}>
                  ₹{(selectedPartner.cash_to_collect || 0).toFixed(2)}
                </div>
              </div>

              {(selectedPartner.cash_to_collect || 0) > 0 && (
                <button
                  onClick={() => clearPayment(selectedPartner.id, selectedPartner.name, selectedPartner.cash_to_collect)}
                  style={{
                    backgroundColor: '#16a34a',
                    color: 'white',
                    border: 'none',
                    padding: '10px 16px',
                    borderRadius: '6px',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    fontSize: '13px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <Banknote size={16} /> Clear Payment
                </button>
              )}
            </div>

            <div style={{ marginBottom: '24px' }}>
              <h3 style={{ margin: '0 0 12px 0', fontSize: '16px', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Clock size={18} color="#ea580c" /> Currently Active Orders
              </h3>
              {selectedPartner.active_orders.length === 0 ? (
                <div style={{ padding: '12px', backgroundColor: '#f1f5f9', color: '#475569', borderRadius: '6px', fontSize: '13px' }}>No active orders. Partner is free.</div>
              ) : (
                selectedPartner.active_orders.map(order => (
                  <div key={order.id} style={{ padding: '12px', backgroundColor: '#fff7ed', border: '1px solid #ffedd5', borderRadius: '6px', marginBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 'bold', color: '#c2410c', fontSize: '14px', marginBottom: '4px' }}>Order #{order.id}</div>
                      <div style={{ fontSize: '13px', color: '#9a3412' }}>
                        Status: <strong>{order.status || 'Placed'}</strong>
                        {order.grandTotal !== undefined && order.grandTotal !== null ? ` • ₹${order.grandTotal}` : ''}
                        {order.payment_method ? ` • ${order.payment_method}` : ''}
                      </div>
                    </div>
                    <button
                      onClick={() => markOrderDelivered(order.id, selectedPartner.name)}
                      style={{
                        backgroundColor: '#16a34a',
                        color: 'white',
                        border: 'none',
                        padding: '8px 14px',
                        borderRadius: '6px',
                        fontWeight: 'bold',
                        cursor: 'pointer',
                        fontSize: '12px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      <CheckCircle size={15} /> Mark as Delivered
                    </button>
                  </div>
                ))
              )}
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h3 style={{ margin: '0', fontSize: '16px', color: '#0f172a', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <CheckCircle size={18} color="#16a34a" /> Delivered Orders History
                </h3>
                {(startDate || endDate) && <span style={{ fontSize: '12px', color: '#64748b', backgroundColor: '#f1f5f9', padding: '2px 8px', borderRadius: '12px' }}>Filtered by Date</span>}
              </div>
              
              {selectedPartner.delivered_orders.length === 0 ? (
                <div style={{ padding: '12px', backgroundColor: '#f1f5f9', color: '#475569', borderRadius: '6px', fontSize: '13px' }}>No delivered orders found in this timeframe.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {selectedPartner.delivered_orders.map(order => (
                    <div key={order.id} style={{ border: '1px solid #e2e8f0', borderRadius: '6px', padding: '12px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                        <span style={{ fontWeight: 'bold', color: '#0f172a', fontSize: '14px' }}>Order #{order.id}</span>
                        <span style={{ color: '#64748b', fontSize: '12px' }}>{new Date(order.date).toLocaleString()}</span>
                      </div>
                      <div style={{ fontSize: '13px', color: '#475569', marginBottom: '8px' }}>Amount: ₹{order.grandTotal}</div>
                      
                      {order.delivery_partner_rating ? (
                        <div style={{ backgroundColor: '#f8fafc', padding: '8px', borderRadius: '4px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '4px' }}>
                            <Star size={14} fill="#ea580c" color="#ea580c" />
                            <span style={{ fontWeight: 'bold', fontSize: '13px', color: '#ea580c' }}>Customer Rating: {order.delivery_partner_rating}</span>
                          </div>
                          {order.delivery_partner_review && (
                            <div style={{ fontSize: '13px', color: '#475569', fontStyle: 'italic' }}>"{order.delivery_partner_review}"</div>
                          )}
                        </div>
                      ) : (
                        <div style={{ fontSize: '12px', color: '#94a3b8' }}>No customer rating provided.</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default DeliveryPartners;

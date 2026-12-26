import React, { useState, useEffect, useRef } from 'react';
import { API_BASE_URL } from '../config';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { GoogleLogin } from '@react-oauth/google';
import { jwtDecode } from "jwt-decode";
import { Capacitor } from '@capacitor/core';
import { GoogleAuth } from '@codetrix-studio/capacitor-google-auth';
import { PushNotifications } from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import DeliveryDashboard from './DeliveryDashboard';
import DeliveryHistory from './DeliveryHistory';
import DeliveryAccount from './DeliveryAccount';
import DeliveryWallet from './DeliveryWallet';
import { MapPin, Phone, User, Home, Package, Clock, History, Bell, Wallet } from 'lucide-react';

export default function DeliveryLayout() {
  const [deliveryUser, setDeliveryUser] = useState(() => {
    try {
      const item = window.localStorage.getItem('deliveryUser');
      return item ? JSON.parse(item) : null;
    } catch {
      return null;
    }
  });

  const [isRegistering, setIsRegistering] = useState(false);
  const [tempUser, setTempUser] = useState(null);
  const [phone, setPhone] = useState('');
  const [hubId, setHubId] = useState('');
  const [hubs, setHubs] = useState([]);

  // Global order state
  const [orders, setOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const prevOrderIds = useRef(new Set());
  const [notificationPermission, setNotificationPermission] = useState('default');
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [viewedNotifIds, setViewedNotifIds] = useState(() => {
    try { return JSON.parse(window.localStorage.getItem('deliveryViewedNotifs') || '[]'); } catch { return []; }
  });

  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (deliveryUser) {
      window.localStorage.setItem('deliveryUser', JSON.stringify(deliveryUser));
    } else {
      window.localStorage.removeItem('deliveryUser');
    }
  }, [deliveryUser]);

  useEffect(() => {
    if (!deliveryUser) {
      fetch(`${API_BASE_URL}/api/hubs`)
        .then(res => (res.ok ? res.json() : []))
        .then(data => setHubs(Array.isArray(data) ? data.filter(h => h.is_active) : []))
        .catch(err => console.error("Error fetching hubs:", err));
    }
  }, [deliveryUser]);

  useEffect(() => {
    if ('Notification' in window) {
      setNotificationPermission(Notification.permission);
      if (Notification.permission !== 'granted' && Notification.permission !== 'denied') {
        Notification.requestPermission().then(permission => {
          setNotificationPermission(permission);
        });
      }
    }
  }, []);

  const fetchOrders = () => {
    if (!deliveryUser) return;

    fetch(`${API_BASE_URL}/api/delivery/orders/${deliveryUser.email}`)
      .then(async res => {
        if (res.status === 404) {
          console.warn("Delivery user not found or deleted on server; clearing session.");
          setOrders([]);
          setLoadingOrders(false);
          setDeliveryUser(null);
          return null;
        }
        if (!res.ok) {
          throw new Error(`Failed to fetch orders (HTTP ${res.status})`);
        }
        return res.json();
      })
      .then(data => {
        if (data === null) return;
        const orderList = Array.isArray(data) ? data : [];
        setOrders(orderList);
        setLoadingOrders(false);

        const activeOrders = orderList.filter(o => o.status !== 'Delivered' && o.status !== 'Cancelled');
        const currentOrderIds = new Set(activeOrders.map(o => o.id));

        if (prevOrderIds.current.size > 0) {
          const newOrders = activeOrders.filter(o => !prevOrderIds.current.has(o.id));
          if (newOrders.length > 0) {
            if (Capacitor.isNativePlatform()) {
              LocalNotifications.schedule({
                notifications: [
                  {
                    title: 'New Delivery Assigned! 📦',
                    body: `You have been assigned ${newOrders.length} new order(s). Open app to view details.`,
                    id: Math.floor(Math.random() * 100000),
                    schedule: { at: new Date(Date.now() + 100) },
                    sound: 'default'
                  }
                ]
              }).catch(e => console.error("Failed to schedule local notification", e));
            } else if ('Notification' in window && Notification.permission === 'granted') {
              new Notification('New Delivery Assigned! 📦', {
                body: `You have been assigned ${newOrders.length} new order(s). Open the app to view details.`,
                icon: '/vite.svg'
              });
            } else {
              alert(`New Delivery Assigned! You have ${newOrders.length} new order(s).`);
            }
            try {
              const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
              audio.play();
            } catch (e) { console.error("Could not play sound", e); }
          }
        }
        prevOrderIds.current = currentOrderIds;
      })
      .catch(err => {
        console.error(err);
        setLoadingOrders(false);
      });
  };

  useEffect(() => {
    if (deliveryUser) {
      fetchOrders();
      const interval = setInterval(fetchOrders, 10000);
      return () => clearInterval(interval);
    }
  }, [deliveryUser]);

  useEffect(() => {
    if (deliveryUser && Capacitor.isNativePlatform()) {
      LocalNotifications.requestPermissions();
      PushNotifications.requestPermissions().then(result => {
        if (result.receive === 'granted') {
          PushNotifications.register();
        }
      });

      const listener = PushNotifications.addListener('registration', (token) => {
        fetch(`${API_BASE_URL}/api/device-tokens`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: token.value, role: 'delivery', identifier: deliveryUser.email })
        }).catch(e => console.error('Failed to save delivery token', e));
      });

      const pushReceivedListener = PushNotifications.addListener('pushNotificationReceived', (notification) => {
        LocalNotifications.schedule({
          notifications: [
            {
              title: notification.title || 'New Delivery Notification 📦',
              body: notification.body || notification.text || 'You have a new delivery update.',
              id: Math.floor(Math.random() * 100000),
              schedule: { at: new Date(Date.now() + 100) },
              sound: 'default'
            }
          ]
        }).catch(e => console.error('Error scheduling push local notification', e));
      });

      return () => {
        listener.then(l => l.remove());
        pushReceivedListener.then(l => l.remove());
      };
    }
  }, [deliveryUser]);

  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      GoogleAuth.initialize({
        clientId: '85836218573-cmeh6gk3t4hbvsiu598jpm674tbd0b89.apps.googleusercontent.com',
        androidClientId: '85836218573-k2irh99ooeo6nsuubm29mnhih8j9o4iq.apps.googleusercontent.com',
        serverClientId: '85836218573-cmeh6gk3t4hbvsiu598jpm674tbd0b89.apps.googleusercontent.com',
        scopes: ['profile', 'email'],
        grantOfflineAccess: true
      });
    }
  }, []);

  const isNativeApp = Capacitor.isNativePlatform() || (window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) || window.location.protocol === 'capacitor:' || window.location.protocol === 'file:';

  const handleNativeGoogleLogin = async () => {
    try {
      try {
        await GoogleAuth.initialize({
          clientId: '85836218573-cmeh6gk3t4hbvsiu598jpm674tbd0b89.apps.googleusercontent.com',
          androidClientId: '85836218573-k2irh99ooeo6nsuubm29mnhih8j9o4iq.apps.googleusercontent.com',
          serverClientId: '85836218573-cmeh6gk3t4hbvsiu598jpm674tbd0b89.apps.googleusercontent.com',
          scopes: ['profile', 'email'],
          grantOfflineAccess: true
        });
      } catch (initErr) {
        console.warn('GoogleAuth initialize warning:', initErr);
      }

      const user = await GoogleAuth.signIn();
      const { email, name } = user;
      const picture = user.imageUrl || '';

      const apiUrl = `${API_BASE_URL}/api/delivery/login`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name, picture })
      });
      
      const resText = await res.text();
      let data;
      try {
        data = JSON.parse(resText);
      } catch (e) {
        alert(
          `❌ BACKEND RESPONSE PARSE ERROR\n\n` +
          `• App Version: v1.0.11\n` +
          `• Target URL: ${apiUrl}\n` +
          `• HTTP Status: ${res.status} ${res.statusText}\n` +
          `• Raw Response: ${resText.substring(0, 300)}`
        );
        return;
      }

      if (res.ok && data.id) {
        setDeliveryUser(data);
      } else if (res.status === 403) {
        alert("Access Denied (403): " + (data.detail || "Account deleted."));
      } else if (res.status === 400 && data.detail && data.detail.includes("Phone and Hub ID")) {
        setTempUser({ email, name, picture });
        setIsRegistering(true);
      } else {
        alert(
          `❌ LOGIN FAILED\n\n` +
          `• App Version: v1.0.11\n` +
          `• HTTP Status: ${res.status}\n` +
          `• Error Detail: ${data.detail || JSON.stringify(data)}\n` +
          `• Target URL: ${apiUrl}`
        );
      }
    } catch (err) {
      console.error('Native Google login error:', err);
      try {
        await GoogleAuth.signOut();
      } catch (e) { }

      const errCode = err?.code || err?.statusCode || (typeof err === 'object' ? JSON.stringify(err) : err);
      const errMsg = err?.message || err?.errorMessage || String(err);

      const diagInfo = 
        `❌ GOOGLE LOGIN FAILED\n\n` +
        `• App Version: v1.0.11\n` +
        `• Package: com.jupiterfresh.delivery\n` +
        `• API Base URL: ${API_BASE_URL}\n` +
        `• Error Code: ${errCode}\n` +
        `• Error Details: ${errMsg}\n\n` +
        `🔑 KEY & CONFIG:\n` +
        `• Client ID used: 85836218573-k2irh99ooeo6nsuubm29mnhih8j9o4iq.apps.googleusercontent.com\n` +
        `• Expected Keystore SHA-1: 22:B3:41:6D:39:06:99:08:39:F6:8A:73:05:E1:87:CA:62:52:D7:38`;

      alert(diagInfo);
    }
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    const decoded = jwtDecode(credentialResponse.credential);
    const { email, name, picture } = decoded;

    try {
      const res = await fetch(`${API_BASE_URL}/api/delivery/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name, picture })
      });
      const data = await res.json();

      if (res.ok && data.id) {
        setDeliveryUser(data);
      } else if (res.status === 403) {
        alert(data.detail || "Access denied.");
      } else if (res.status === 400 && data.detail.includes("Phone and Hub ID")) {
        setTempUser({ email, name, picture });
        setIsRegistering(true);
      }
    } catch (err) {
      console.error(err);
      alert("Network error.");
    }
  };

  const handleRegister = async () => {
    if (!phone || !hubId) {
      alert("Please enter phone number and select a hub.");
      return;
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/delivery/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...tempUser, phone, hub_id: parseInt(hubId) })
      });
      const data = await res.json();
      if (res.ok) {
        setDeliveryUser(data);
        setIsRegistering(false);
      } else if (res.status === 403) {
        alert(data.detail || "Access denied.");
      } else {
        alert("Registration failed");
      }
    } catch (err) {
      console.error(err);
      alert("Network error.");
    }
  };

  const handleLogout = () => {
    setDeliveryUser(null);
    navigate('/delivery');
  };

  const activeTab = location.pathname.split('/').pop() || 'active';
  const safeOrders = Array.isArray(orders) ? orders : [];
  const activeOrders = safeOrders.filter(o => o.status !== 'Delivered' && o.status !== 'Cancelled');
  const activeOrdersCount = activeOrders.length;
  const unreadOrders = activeOrders.filter(o => !viewedNotifIds.includes(o.id));

  // Calculate pending cash to be collected for wallet badge
  const pendingCodCash = safeOrders
    .filter(o => o.status === 'Delivered' && (o.payment_method === 'COD' || o.payment_method === 'Pay on Delivery') && (!o.cash_cleared || o.cash_cleared === 0))
    .reduce((sum, o) => sum + (o.grandTotal || 0), 0);

  let walletBadgeText = null;
  if (pendingCodCash > 1000) {
    walletBadgeText = '1K+';
  } else if (pendingCodCash > 0) {
    walletBadgeText = `${Math.round(pendingCodCash)}`;
  }

  const handleBellClick = () => {
    if (!isNotificationOpen) {
      setIsNotificationOpen(true);
    } else {
      setIsNotificationOpen(false);
      if (unreadOrders.length > 0) {
        const newViewed = [...viewedNotifIds, ...unreadOrders.map(o => o.id)];
        setViewedNotifIds(newViewed);
        window.localStorage.setItem('deliveryViewedNotifs', JSON.stringify(newViewed));
      }
    }
  };

  if (!deliveryUser) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#e2e8f0' }}>
        <div style={{ width: '100%', maxWidth: '480px', minHeight: '100vh', backgroundColor: '#f0fdf4', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 20px rgba(0,0,0,0.1)', padding: '24px', boxSizing: 'border-box' }}>
          <div style={{ padding: '32px', backgroundColor: 'white', borderRadius: '16px', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)', width: '100%', textAlign: 'center' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '16px' }}>
              <div style={{ width: '64px', height: '64px', backgroundColor: 'var(--primary-green)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Package size={32} color="white" />
              </div>
            </div>
            <h2 style={{ color: '#1e293b', marginBottom: '8px' }}>Delivery Partner App</h2>
            <p style={{ color: '#64748b', marginBottom: '32px', fontSize: '14px' }}>Login to manage your deliveries</p>

            {!isRegistering ? (
              <div style={{ display: 'flex', justifyContent: 'center', width: '100%' }}>
                {isNativeApp ? (
                  <button
                    onClick={handleNativeGoogleLogin}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '12px',
                      width: '100%',
                      padding: '12px 24px',
                      backgroundColor: '#ffffff',
                      color: '#3c4043',
                      border: '1px solid #dadce0',
                      borderRadius: '24px',
                      fontSize: '14px',
                      fontWeight: '500',
                      cursor: 'pointer',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.08)'
                    }}
                  >
                    <img src="https://upload.wikimedia.org/wikipedia/commons/5/53/Google_%22G%22_Logo.svg" alt="Google Logo" style={{ width: '20px', height: '20px' }} />
                    Sign in with Google
                  </button>
                ) : (
                  <GoogleLogin
                    onSuccess={handleGoogleSuccess}
                    onError={(err) => alert('Web Login Failed: ' + JSON.stringify(err))}
                    useOneTap
                  />
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', textAlign: 'left' }}>
                <p style={{ margin: 0, fontSize: '14px', color: '#1e293b', fontWeight: 'bold' }}>Complete your profile</p>
                <div>
                  <label style={{ fontSize: '12px', color: '#64748b', display: 'block', marginBottom: '4px' }}>Phone Number</label>
                  <div style={{ display: 'flex', alignItems: 'center', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '8px 12px' }}>
                    <Phone size={16} color="#64748b" style={{ marginRight: '8px' }} />
                    <input
                      type="tel"
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      placeholder="Enter phone number"
                      style={{ border: 'none', outline: 'none', width: '100%', fontSize: '14px' }}
                    />
                  </div>
                </div>
                <div>
                  <label style={{ fontSize: '12px', color: '#64748b', display: 'block', marginBottom: '4px' }}>Select Hub</label>
                  <div style={{ display: 'flex', alignItems: 'center', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '8px 12px' }}>
                    <Home size={16} color="#64748b" style={{ marginRight: '8px' }} />
                    <select
                      value={hubId}
                      onChange={e => setHubId(e.target.value)}
                      style={{ border: 'none', outline: 'none', width: '100%', fontSize: '14px', backgroundColor: 'transparent' }}
                    >
                      <option value="">Select a Hub</option>
                      {hubs.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
                    </select>
                  </div>
                </div>
                <button
                  onClick={handleRegister}
                  style={{ backgroundColor: 'var(--primary-green)', color: 'white', border: 'none', padding: '12px', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', marginTop: '8px' }}
                >
                  Register
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (deliveryUser.is_disabled) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fef2f2' }}>
        <div style={{ padding: '32px', backgroundColor: 'white', borderRadius: '16px', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)', textAlign: 'center', maxWidth: '400px' }}>
          <div style={{ width: '64px', height: '64px', backgroundColor: '#ef4444', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
            <User size={32} color="white" />
          </div>
          <h2 style={{ color: '#991b1b', margin: '0 0 8px 0' }}>Account Disabled</h2>
          <p style={{ color: '#7f1d1d', margin: '0 0 24px 0' }}>Your account has been banned or disabled by the administrator. You cannot receive any orders.</p>
          <button onClick={handleLogout} style={{ padding: '12px 24px', backgroundColor: '#ef4444', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' }}>
            Log Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#e2e8f0', display: 'flex', justifyContent: 'center' }}>
      <div style={{ width: '100%', maxWidth: '480px', minHeight: '100vh', backgroundColor: '#f8fafc', display: 'flex', flexDirection: 'column', position: 'relative', boxShadow: '0 0 20px rgba(0,0,0,0.1)' }}>

        {/* Global Header */}
        <header style={{
          position: 'fixed',
          top: 0,
          left: '50%',
          transform: 'translateX(-50%)',
          width: '100%',
          maxWidth: '480px',
          boxSizing: 'border-box',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingTop: isNativeApp ? 'calc(36px + env(safe-area-inset-top, 0px))' : '16px',
          paddingBottom: '14px',
          paddingLeft: '24px',
          paddingRight: '24px',
          backgroundColor: 'white',
          boxShadow: '0 2px 4px rgba(0,0,0,0.05)',
          zIndex: 10
        }}>
          <h1 style={{ fontSize: '18px', fontWeight: 'bold', color: '#1e293b', margin: 0 }}>Jupiter Fresh Partner</h1>
          <div style={{ position: 'relative', cursor: 'pointer' }} onClick={handleBellClick}>
            <Bell size={24} color="#64748b" />
            {unreadOrders.length > 0 && (
              <span style={{
                position: 'absolute', top: '-4px', right: '-4px', backgroundColor: '#ef4444', color: 'white',
                fontSize: '10px', fontWeight: 'bold', padding: '2px 6px', borderRadius: '10px',
                border: '2px solid white'
              }}>
                {unreadOrders.length}
              </span>
            )}
          </div>

          {isNotificationOpen && (
            <>
              <div 
                style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 15 }} 
                onClick={handleBellClick} 
              />
              <div style={{ position: 'absolute', top: isNativeApp ? 'calc(85px + env(safe-area-inset-top, 0px))' : '70px', right: '24px', width: '320px', maxWidth: 'calc(100vw - 48px)', backgroundColor: 'white', borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.15)', zIndex: 20, maxHeight: '400px', overflowY: 'auto' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h3 style={{ margin: 0, fontSize: '14px', color: '#1e293b' }}>Notifications</h3>
                </div>
                {activeOrders.length === 0 ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8', fontSize: '13px' }}>
                    No notifications
                  </div>
                ) : (
                  <div>
                    {activeOrders.map(order => {
                      const isUnread = !viewedNotifIds.includes(order.id);
                      return (
                        <div key={order.id} style={{ padding: '12px 16px', borderBottom: '1px solid #f1f5f9', backgroundColor: isUnread ? '#eff6ff' : '#ffffff', position: 'relative' }}>
                          {isUnread && <div style={{ position: 'absolute', top: '16px', left: '6px', width: '6px', height: '6px', backgroundColor: '#3b82f6', borderRadius: '50%' }} />}
                          <p style={{ margin: 0, fontSize: '13px', color: '#334155', lineHeight: '1.4', paddingLeft: isUnread ? '8px' : '0' }}>
                            <strong>{order.deliveryDetails?.name || 'Customer'}</strong> placed an order of <strong>₹{order.grandTotal}</strong> on {order.date}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </header>

        {/* Main Content Area */}
        <main style={{
          flex: 1,
          paddingTop: isNativeApp ? 'calc(105px + env(safe-area-inset-top, 0px))' : '80px',
          paddingBottom: isNativeApp ? 'calc(95px + env(safe-area-inset-bottom, 0px))' : '70px',
          paddingLeft: '16px',
          paddingRight: '16px',
          overflowY: 'auto'
        }}>
          <Routes>
            <Route path="/active" element={<DeliveryDashboard user={deliveryUser} orders={orders} loading={loadingOrders} onRefresh={fetchOrders} />} />
            <Route path="/history" element={<DeliveryHistory user={deliveryUser} orders={orders} loading={loadingOrders} />} />
            <Route path="/wallet" element={<DeliveryWallet user={deliveryUser} />} />
            <Route path="/account" element={<DeliveryAccount user={deliveryUser} setUser={setDeliveryUser} onLogout={handleLogout} />} />
            <Route path="/*" element={<Navigate to="/delivery/active" replace />} />
          </Routes>
        </main>

        {/* Bottom Navigation */}
        <nav style={{
          position: 'fixed',
          bottom: 0,
          left: '50%',
          transform: 'translateX(-50%)',
          width: '100%',
          maxWidth: '480px',
          backgroundColor: 'white',
          display: 'flex',
          justifyContent: 'space-around',
          alignItems: 'center',
          paddingTop: '10px',
          paddingBottom: isNativeApp ? 'calc(26px + env(safe-area-inset-bottom, 0px))' : '12px',
          boxShadow: '0 -2px 10px rgba(0,0,0,0.05)',
          borderTop: '1px solid #e2e8f0',
          boxSizing: 'border-box',
          zIndex: 10
        }}>
          <div onClick={() => navigate('/delivery/active')} style={{ flex: 1, position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', cursor: 'pointer', color: activeTab === 'active' || activeTab === 'delivery' ? 'var(--primary-green)' : '#94a3b8' }}>
            <Home size={22} />
            <span style={{ fontSize: '11px', fontWeight: '600' }}>Active</span>
            {activeOrdersCount > 0 && (
              <span style={{
                position: 'absolute', top: '-4px', right: 'calc(50% - 18px)', backgroundColor: '#ef4444', color: 'white',
                fontSize: '10px', fontWeight: 'bold', padding: '2px 5px', borderRadius: '10px',
                border: '2px solid white'
              }}>
                {activeOrdersCount}
              </span>
            )}
          </div>
          <div onClick={() => navigate('/delivery/history')} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', cursor: 'pointer', color: activeTab === 'history' ? 'var(--primary-green)' : '#94a3b8' }}>
            <History size={22} />
            <span style={{ fontSize: '11px', fontWeight: '600' }}>History</span>
          </div>
          <div onClick={() => navigate('/delivery/wallet')} style={{ flex: 1, position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', cursor: 'pointer', color: activeTab === 'wallet' ? 'var(--primary-green)' : '#94a3b8' }}>
            <Wallet size={22} />
            <span style={{ fontSize: '11px', fontWeight: '600' }}>Wallet</span>
            {walletBadgeText && (
              <span style={{
                position: 'absolute', top: '-4px', right: 'calc(50% - 22px)', backgroundColor: '#ef4444', color: 'white',
                fontSize: '10px', fontWeight: 'bold', padding: '2px 5px', borderRadius: '10px',
                border: '2px solid white', lineHeight: '1'
              }}>
                {walletBadgeText}
              </span>
            )}
          </div>
          <div onClick={() => navigate('/delivery/account')} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', cursor: 'pointer', color: activeTab === 'account' ? 'var(--primary-green)' : '#94a3b8' }}>
            <User size={22} />
            <span style={{ fontSize: '11px', fontWeight: '600' }}>Account</span>
          </div>
        </nav>
      </div>
    </div>
  );
}


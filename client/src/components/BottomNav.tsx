import { NavLink } from 'react-router-dom';
import { Camera, Shirt, Sparkles, UserRound } from 'lucide-react';

const items = [
  { to: '/', label: '今日穿搭', icon: Sparkles, end: true },
  { to: '/wardrobe', label: '衣柜', icon: Shirt, end: false },
  { to: '/capture', label: '拍照', icon: Camera, end: false, center: true },
  { to: '/me', label: '我的', icon: UserRound, end: false },
];

export function BottomNav() {
  return (
    <nav className="bottom-nav" aria-label="底部导航">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => `nav-item ${item.center ? 'nav-item--center' : ''} ${isActive ? 'is-active' : ''}`}
          >
            {({ isActive }) => (
              <>
                <span className={`nav-item__icon ${item.center ? 'nav-item__icon--center' : ''}`}>
                  <Icon size={item.center ? 24 : 21} strokeWidth={item.center ? 2.2 : isActive ? 2.3 : 1.9} />
                </span>
                <span className="nav-item__label">{item.label}</span>
              </>
            )}
          </NavLink>
        );
      })}
    </nav>
  );
}

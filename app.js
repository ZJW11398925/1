// 全局状态
let state = {
    cameras: [],
    filteredCameras: [],
    selectedCamera: null,
    currentFilter: 'all',
    mapLoaded: true,
    mapScale: 1,
    mapTranslateX: 0,
    mapTranslateY: 0,
    isPinching: false,
    pinchStartDistance: 0,
    pinchStartScale: 1,
    isDragging: false,
    dragStartX: 0,
    dragStartY: 0,
    dragStartTranslateX: 0,
    dragStartTranslateY: 0,
    isLocked: false,
    // 筛选器状态
    indoorOutdoorFilter: 'all',
    floorFilter: 'all',
    areaFilter: 'all',
    // 地图选择器状态
    isMapPickerOpen: false,
    pickerX: 50,
    pickerY: 50,
    pickerDirection: 90,
    pickerRange: 60,
    pickerStep: 1, // 1=选择位置, 2=调整范围
    isDraggingHandle: false,
    dragHandle: null, // 'center', 'handle1', 'handle2'
    tempCameraData: null,
    isEditingCamera: false,
    // 扇形显示状态
    shownRangeCameraId: null,
    // 图片查看器状态
    viewerImages: [],
    viewerCurrentIndex: 0,
    viewerScale: 1,
    viewerTranslateX: 0,
    viewerTranslateY: 0,
    viewerIsDragging: false,
    viewerDragStartX: 0,
    viewerDragStartY: 0
};

// 默认摄像头数据
const defaultCameras = [
    {
        id: 1,
        name: '学校正门',
        location: '学校正门',
        indoorOutdoor: '室外',
        floor: '1层',
        x: 20,
        y: 30,
        description: '学校大门入口处',
        images: [],
        direction: 90,
        range: 60
    },
    {
        id: 2,
        name: '操场入口',
        location: '操场',
        indoorOutdoor: '室外',
        floor: '1层',
        x: 70,
        y: 50,
        description: '操场入口摄像头',
        images: [],
        direction: 180,
        range: 90
    }
];

// 本地存储工具
const storage = {
    STORAGE_KEY: 'camera_map_data',
    LOCK_KEY: 'camera_map_lock',
    PASSWORD_KEY: 'camera_map_password',
    DEFAULT_PASSWORD: '123456',

    initDefaultData() {
        const data = localStorage.getItem(this.STORAGE_KEY);
        if (!data) {
            this.saveCameras(defaultCameras);
        }
        const password = localStorage.getItem(this.PASSWORD_KEY);
        if (!password) {
            localStorage.setItem(this.PASSWORD_KEY, this.DEFAULT_PASSWORD);
        }
        const isLocked = localStorage.getItem(this.LOCK_KEY);
        state.isLocked = isLocked === 'true';
    },

    getCameras() {
        const data = localStorage.getItem(this.STORAGE_KEY);
        return data ? JSON.parse(data) : defaultCameras;
    },

    saveCameras(cameras) {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(cameras));
            return true;
        } catch (e) {
            if (e.name === 'QuotaExceededError') {
                console.error('存储空间不足，无法保存数据');
                alert('存储空间不足！\n\n图片数据太大，无法保存。建议：\n1. 删除一些旧图片\n2. 使用更小的图片\n3. 清除浏览器缓存后重试');
                return false;
            }
            console.error('保存数据失败:', e);
            return false;
        }
    },

    toggleLock() {
        const newLockState = !state.isLocked;
        localStorage.setItem(this.LOCK_KEY, newLockState.toString());
        state.isLocked = newLockState;
        return newLockState;
    },

    setPassword(newPassword) {
        localStorage.setItem(this.PASSWORD_KEY, newPassword);
    },

    verifyPassword(password) {
        const storedPassword = localStorage.getItem(this.PASSWORD_KEY);
        return password === storedPassword;
    }
};

// 选项选择弹窗 - 返回 Promise
function showOptionModal(title, options, defaultValue) {
    return new Promise((resolve) => {
        const modal = document.getElementById('optionModal');
        const titleEl = document.getElementById('optionTitle');
        const bodyEl = document.getElementById('optionBody');
        
        if (!modal || !titleEl || !bodyEl) {
            // 如果弹窗不存在，回退到 prompt
            const result = prompt(title + '\n选项：' + options.join('、'), defaultValue);
            resolve(result);
            return;
        }
        
        titleEl.textContent = title;
        
        // 生成选项
        bodyEl.innerHTML = options.map(option => `
            <div class="option-item ${option === defaultValue ? 'selected' : ''}" 
                 onclick="selectOption('${option}')">
                ${option}
            </div>
        `).join('');
        
        // 存储回调函数
        window._optionCallback = resolve;
        
        modal.style.display = 'flex';
    });
}

// 选择选项
function selectOption(value) {
    const modal = document.getElementById('optionModal');
    modal.style.display = 'none';
    
    if (window._optionCallback) {
        window._optionCallback(value);
        window._optionCallback = null;
    }
}

// 关闭选项弹窗
function closeOptionModal() {
    const modal = document.getElementById('optionModal');
    modal.style.display = 'none';
    
    if (window._optionCallback) {
        window._optionCallback(null);
        window._optionCallback = null;
    }
}

// 初始化
async function init() {
    storage.initDefaultData();
    loadCameras();
    setupTouchEvents();
    updateLockStatus();
}

// 加载摄像头数据
function loadCameras() {
    state.cameras = storage.getCameras().map(camera => {
        let indoorOutdoor = camera.indoorOutdoor || '室内';
        let floor = camera.floor || '1层';
        
        if (!camera.indoorOutdoor && camera.floor) {
            if (camera.floor === '室外') {
                indoorOutdoor = '室外';
                floor = '1层';
            } else {
                indoorOutdoor = '室内';
            }
        }
        
        return {
            ...camera,
            indoorOutdoor: indoorOutdoor,
            floor: floor,
            direction: camera.direction || 90,
            range: camera.range || 60
        };
    });
    state.filteredCameras = [...state.cameras];
    generateFloorFilters();
    renderMarkers();
    renderCameraList();
}

// 生成楼层筛选器
function generateFloorFilters() {
    const floors = [...new Set(state.cameras.map(c => c.floor))].sort();
    const container = document.getElementById('floorFilterScroll');
    
    if (!container) {
        console.error('floorFilterScroll container not found');
        return;
    }
    
    let html = '<div class="filter-item active" data-filter-type="floor" data-filter="all" onclick="filterCameras(\'floor\', \'all\')">全部楼层</div>';
    
    floors.forEach(floor => {
        html += `<div class="filter-item" data-filter-type="floor" data-filter="${floor}" onclick="filterCameras('floor', '${floor}')">${floor}</div>`;
    });
    
    container.innerHTML = html;
    console.log('Floor filters generated:', floors);
}

// 筛选摄像头
function filterCameras(filterType, filterValue) {
    console.log('Filter called:', filterType, filterValue);
    
    if (filterType === 'indoorOutdoor') {
        state.indoorOutdoorFilter = filterValue;
    } else if (filterType === 'floor') {
        state.floorFilter = filterValue;
    } else if (filterType === 'area') {
        state.areaFilter = filterValue;
    }
    
    // 更新筛选器样式
    document.querySelectorAll('.filter-item').forEach(item => {
        const itemType = item.dataset.filterType;
        const itemFilter = item.dataset.filter;
        
        if (itemType && itemType === filterType) {
            item.classList.toggle('active', itemFilter === filterValue);
        }
    });
    
    // 筛选数据
    state.filteredCameras = state.cameras.filter(item => {
        const matchIndoorOutdoor = state.indoorOutdoorFilter === 'all' || item.indoorOutdoor === state.indoorOutdoorFilter;
        const matchFloor = state.floorFilter === 'all' || item.floor === state.floorFilter;
        const matchArea = state.areaFilter === 'all' || item.location === state.areaFilter;
        return matchIndoorOutdoor && matchFloor && matchArea;
    });
    
    console.log('Filtered cameras:', state.filteredCameras.length, 'of', state.cameras.length);
    
    renderMarkers();
    renderCameraList();
}

// 渲染标记点
function renderMarkers() {
    const container = document.getElementById('markersContainer');
    container.innerHTML = '';
    
    // 检测重叠的标记点
    const overlapThreshold = 6; // 重叠检测阈值（百分比）
    const overlappingIds = new Set();
    
    state.filteredCameras.forEach((camera, index) => {
        state.filteredCameras.forEach((otherCamera, otherIndex) => {
            if (index >= otherIndex) return;
            
            const dx = camera.x - otherCamera.x;
            const dy = camera.y - otherCamera.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            if (distance < overlapThreshold) {
                overlappingIds.add(camera.id);
                overlappingIds.add(otherCamera.id);
            }
        });
    });
    
    // 渲染标记点
    state.filteredCameras.forEach(camera => {
        const marker = document.createElement('div');
        marker.className = `camera-marker ${state.selectedCamera && state.selectedCamera.id === camera.id ? 'selected' : ''}`;
        
        // 使用原始坐标
        marker.style.left = `${camera.x}%`;
        marker.style.top = `${camera.y}%`;
        
        // 检查是否重叠
        const hasOverlap = overlappingIds.has(camera.id);
        
        // 根据楼层显示不同颜色
        const floorColors = {
            '1层': '#c41e3a',
            '2层': '#2196F3',
            '3层': '#4CAF50',
            '4层': '#FF9800',
            '5层': '#9C27B0'
        };
        const markerColor = floorColors[camera.floor] || '#c41e3a';
        
        // 重叠时降低不透明度
        const opacity = hasOverlap ? '0.7' : '1';
        
        marker.innerHTML = `
            <div class="marker-icon" style="opacity: ${opacity}; background: linear-gradient(135deg, ${markerColor} 0%, ${adjustColor(markerColor, -30)} 100%);">
                <span class="marker-number">${camera.id}</span>
            </div>
            <div class="marker-label">
                ${camera.name}
                <br><small>${camera.floor} · ${camera.location}</small>
            </div>
        `;
        marker.onclick = () => onMarkerTap(camera);
        container.appendChild(marker);
    });
}

// 调整颜色亮度
function adjustColor(color, amount) {
    const hex = color.replace('#', '');
    const r = Math.max(0, Math.min(255, parseInt(hex.substr(0, 2), 16) + amount));
    const g = Math.max(0, Math.min(255, parseInt(hex.substr(2, 2), 16) + amount));
    const b = Math.max(0, Math.min(255, parseInt(hex.substr(4, 2), 16) + amount));
    return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

// 渲染摄像头列表
function renderCameraList() {
    const container = document.getElementById('cameraList');
    const count = document.getElementById('cameraCount');
    
    if (count) count.textContent = state.filteredCameras.length;
    if (!container) return;
    
    container.innerHTML = state.filteredCameras.map(camera => `
        <div class="camera-item ${state.selectedCamera && state.selectedCamera.id === camera.id ? 'selected' : ''}" 
             onclick="selectCamera(${camera.id})">
            <div class="camera-name">${camera.id}. ${camera.name}</div>
            <div class="camera-info">
                ${camera.indoorOutdoor} · ${camera.floor} · ${camera.location}
            </div>
        </div>
    `).join('');
}

// 选择摄像头
function selectCamera(id) {
    const camera = state.cameras.find(c => c.id === id);
    if (camera) {
        state.selectedCamera = camera;
        renderMarkers();
        renderCameraList();
        showCameraDetail(camera);
    }
}

// 显示摄像头详情
function showCameraDetail(camera) {
    const detail = document.getElementById('cameraDetail');
    
    if (!detail) return;
    
    detail.style.display = 'block';
    
    let imagesHtml = '';
    if (camera.images && camera.images.length > 0) {
        imagesHtml = camera.images.map((img, index) => `
            <div class="detail-image-wrapper">
                <img src="${img}" class="detail-image" onclick="openImageViewer(${camera.id}, ${index})">
            </div>
        `).join('');
    } else {
        imagesHtml = '<div class="no-images">暂无图片</div>';
    }
    
    detail.innerHTML = `
        <div class="detail-header">
            <div class="detail-title">${camera.name}</div>
            <div class="detail-close" onclick="closeCameraDetail()">×</div>
        </div>
        <div class="detail-info">
            <div class="detail-row">
                <span class="detail-label">位置：</span>
                <span>${camera.location}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">类型：</span>
                <span>${camera.indoorOutdoor} · ${camera.floor}</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">方向：</span>
                <span>${camera.direction}°</span>
            </div>
            <div class="detail-row">
                <span class="detail-label">范围：</span>
                <span>${camera.range}°</span>
            </div>
            ${camera.description ? `
            <div class="detail-row">
                <span class="detail-label">描述：</span>
                <span>${camera.description}</span>
            </div>
            ` : ''}
        </div>
        <div class="detail-images-container">
            ${imagesHtml}
        </div>
    `;
}

// 关闭详情
function closeCameraDetail() {
    document.getElementById('cameraDetail').style.display = 'none';
    state.selectedCamera = null;
    renderMarkers();
}

// 点击标记点
function onMarkerTap(camera) {
    if (state.shownRangeCameraId === camera.id) {
        // 第二次点击，显示详情
        selectCamera(camera.id);
        state.shownRangeCameraId = null;
        renderRangeOverlay();
    } else {
        // 第一次点击，显示范围
        state.shownRangeCameraId = camera.id;
        renderRangeOverlay();
    }
}

// 渲染扇形覆盖层
function renderRangeOverlay() {
    const container = document.getElementById('rangeOverlay');
    if (!container) return;
    
    container.innerHTML = '';
    
    if (!state.shownRangeCameraId) return;
    
    const camera = state.cameras.find(c => c.id === state.shownRangeCameraId);
    if (!camera) return;
    
    console.log('Rendering range for camera:', camera.id, 'direction:', camera.direction, 'range:', camera.range);
    
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.style.position = 'absolute';
    svg.style.top = '0';
    svg.style.left = '0';
    svg.style.width = '100%';
    svg.style.height = '100%';
    svg.style.pointerEvents = 'none';
    
    const cx = camera.x;
    const cy = camera.y;
    const radius = 20; // 扇形半径（百分比）
    
    // 计算角度（转换为弧度，0度朝上，顺时针增加）
    const centerAngleRad = (camera.direction - 90) * Math.PI / 180;
    const halfRangeRad = (camera.range / 2) * Math.PI / 180;
    
    const angle1 = centerAngleRad - halfRangeRad;
    const angle2 = centerAngleRad + halfRangeRad;
    
    // 计算扇形路径点
    const x1 = cx + radius * Math.cos(angle1);
    const y1 = cy + radius * Math.sin(angle1);
    const x2 = cx + radius * Math.cos(angle2);
    const y2 = cy + radius * Math.sin(angle2);
    
    console.log('Sector points:', {cx, cy, x1, y1, x2, y2, angle1, angle2});
    
    // 创建扇形路径 - 使用更柔和的样式
    const largeArc = camera.range > 180 ? 1 : 0;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const pathD = `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`;
    path.setAttribute('d', pathD);
    path.setAttribute('fill', 'rgba(76, 175, 80, 0.25)');
    path.setAttribute('stroke', '#4CAF50');
    path.setAttribute('stroke-width', '0.3');
    
    // 创建中心方向线 - 使用更细的虚线
    const lineEndX = cx + radius * Math.cos(centerAngleRad);
    const lineEndY = cy + radius * Math.sin(centerAngleRad);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', cx);
    line.setAttribute('y1', cy);
    line.setAttribute('x2', lineEndX);
    line.setAttribute('y2', lineEndY);
    line.setAttribute('stroke', '#4CAF50');
    line.setAttribute('stroke-width', '0.5');
    line.setAttribute('stroke-dasharray', '3,3');
    line.setAttribute('opacity', '0.8');
    
    // 创建边界线 - 显示扇形的两条边界
    const bound1EndX = cx + radius * Math.cos(angle1);
    const bound1EndY = cy + radius * Math.sin(angle1);
    const bound2EndX = cx + radius * Math.cos(angle2);
    const bound2EndY = cy + radius * Math.sin(angle2);
    
    const boundLine1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    boundLine1.setAttribute('x1', cx);
    boundLine1.setAttribute('y1', cy);
    boundLine1.setAttribute('x2', bound1EndX);
    boundLine1.setAttribute('y2', bound1EndY);
    boundLine1.setAttribute('stroke', '#4CAF50');
    boundLine1.setAttribute('stroke-width', '0.4');
    boundLine1.setAttribute('opacity', '0.6');
    
    const boundLine2 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    boundLine2.setAttribute('x1', cx);
    boundLine2.setAttribute('y1', cy);
    boundLine2.setAttribute('x2', bound2EndX);
    boundLine2.setAttribute('y2', bound2EndY);
    boundLine2.setAttribute('stroke', '#4CAF50');
    boundLine2.setAttribute('stroke-width', '0.4');
    boundLine2.setAttribute('opacity', '0.6');
    
    // 不再创建中心红点，让摄像头标记自己显示
    
    svg.appendChild(path);
    svg.appendChild(boundLine1);
    svg.appendChild(boundLine2);
    svg.appendChild(line);
    container.appendChild(svg);
}

// 设置触摸事件
function setupTouchEvents() {
    const mapArea = document.getElementById('mapArea');
    const markersContainer = document.getElementById('markersContainer');
    
    // 双击显示所有范围
    mapArea.addEventListener('dblclick', () => {
        state.shownRangeCameraId = null;
        renderRangeOverlay();
    });
    
    // 点击空白区域取消扇形显示
    mapArea.addEventListener('click', (e) => {
        // 如果点击的是标记点，不处理（让标记点的点击事件处理）
        if (e.target.closest('.camera-marker')) return;
        
        // 如果当前有显示的扇形，点击空白区域取消显示
        if (state.shownRangeCameraId) {
            state.shownRangeCameraId = null;
            renderRangeOverlay();
        }
    });
}

// 跳转到设置页面
function goToSettings() {
    if (state.isLocked) {
        const password = prompt('请输入密码解锁：');
        if (password === null) return;
        
        if (!storage.verifyPassword(password)) {
            alert('密码错误！');
            return;
        }
        
        storage.toggleLock();
        updateLockStatus();
        alert('已解锁，现在可以编辑点位。');
    }
    
    document.getElementById('homePage').style.display = 'none';
    document.getElementById('settingsModal').style.display = 'block';
    renderSettingsPage();
}

// 返回首页
function goToHome() {
    document.getElementById('settingsModal').style.display = 'none';
    document.getElementById('homePage').style.display = 'block';
    loadCameras();
}

// 添加新点位
function addNewCamera() {
    if (state.isLocked) {
        alert('请先解锁！');
        return;
    }
    
    state.isEditingCamera = false;
    state.tempCameraData = null;
    openMapPicker();
}

// 渲染设置页面
function renderSettingsPage() {
    const container = document.getElementById('cameraListPage');
    
    if (state.cameras.length === 0) {
        container.innerHTML = '<div class="empty-tip">暂无摄像头点位</div>';
        return;
    }
    
    container.innerHTML = state.cameras.map(camera => `
        <div class="camera-list-item">
            <div class="camera-list-info">
                <div class="camera-list-name">${camera.id}. ${camera.name}</div>
                <div class="camera-list-meta">${camera.indoorOutdoor} · ${camera.floor} · ${camera.location}</div>
                <div class="camera-list-images">📷 ${camera.images ? camera.images.length : 0} 张图片</div>
            </div>
            <div class="camera-list-actions">
                <button class="action-btn images" onclick="openImageManager(${camera.id})">图片</button>
                <button class="action-btn edit" onclick="editCamera(${camera.id})">编辑</button>
                <button class="action-btn delete" onclick="deleteCamera(${camera.id})">删除</button>
            </div>
        </div>
    `).join('');
}

// 更新锁定状态
function updateLockStatus() {
    const lockStatus = document.getElementById('lockStatus');
    if (state.isLocked) {
        lockStatus.innerHTML = '<span>🔒 已锁定 - 需要密码才能编辑</span>';
        lockStatus.style.background = '#ffebee';
        lockStatus.style.color = '#c62828';
    } else {
        lockStatus.innerHTML = '<span>🔓 未锁定 - 可以自由编辑</span>';
        lockStatus.style.background = '#e8f5e9';
        lockStatus.style.color = '#2e7d32';
    }
}

// 切换锁定状态
function toggleLock() {
    if (state.isLocked) {
        const password = prompt('请输入密码解锁：');
        if (password === null) return;
        
        if (!storage.verifyPassword(password)) {
            alert('密码错误！');
            return;
        }
        
        storage.toggleLock();
        updateLockStatus();
        alert('已解锁！');
    } else {
        const password = prompt('请输入密码锁定：');
        if (password === null) return;
        
        if (!storage.verifyPassword(password)) {
            alert('密码错误！');
            return;
        }
        
        storage.toggleLock();
        updateLockStatus();
        alert('已锁定！');
    }
}

// 修改密码
function changePassword() {
    const oldPassword = prompt('请输入当前密码：');
    if (oldPassword === null) return;
    
    if (!storage.verifyPassword(oldPassword)) {
        alert('当前密码错误！');
        return;
    }
    
    const newPassword = prompt('请输入新密码：');
    if (newPassword === null) return;
    
    if (newPassword.length < 6) {
        alert('密码长度至少6位！');
        return;
    }
    
    const confirmPassword = prompt('请再次输入新密码：');
    if (confirmPassword === null) return;
    
    if (newPassword !== confirmPassword) {
        alert('两次输入的密码不一致！');
        return;
    }
    
    storage.setPassword(newPassword);
    alert('密码修改成功！');
}

// 打开地图选择器
function openMapPicker(isEditing = false, cameraData = null) {
    state.isMapPickerOpen = true;
    state.isEditingCamera = isEditing;
    state.pickerStep = 1;
    state.isDraggingHandle = false;
    state.dragHandle = null;
    
    if (isEditing && cameraData) {
        state.pickerX = cameraData.x;
        state.pickerY = cameraData.y;
        state.pickerDirection = cameraData.direction || 90;
        state.pickerRange = cameraData.range || 60;
        state.tempCameraData = { ...cameraData };
    } else {
        state.pickerX = 50;
        state.pickerY = 50;
        state.pickerDirection = 90;
        state.pickerRange = 60;
        state.tempCameraData = null;
    }
    
    document.getElementById('mapPickerModal').style.display = 'block';
    document.getElementById('pickerTip').style.display = 'block';
    document.getElementById('rangeTip').style.display = 'none';
    document.getElementById('pickerRangeSvg').style.display = 'none';
    document.getElementById('rangeInfo').style.display = 'none';
    
    updatePickerMarker();
    setupRangePickerEvents();
}

function closeMapPicker() {
    state.isMapPickerOpen = false;
    document.getElementById('mapPickerModal').style.display = 'none';
}

function onMapPickerClick(event) {
    // 如果正在拖拽手柄，不处理点击
    if (state.isDraggingHandle) return;
    
    // 只有在第1步（选择位置）时才响应点击
    if (state.pickerStep !== 1) return;
    
    const mapImage = document.getElementById('pickerMapImage');
    const container = document.getElementById('mapPickerArea');
    
    const containerRect = container.getBoundingClientRect();
    const imgRect = mapImage.getBoundingClientRect();
    
    // 计算点击位置相对于图片实际显示区域的比例
    // 图片在容器中居中显示，需要计算图片的实际位置和尺寸
    const clickX = event.clientX - imgRect.left;
    const clickY = event.clientY - imgRect.top;
    
    const x = (clickX / imgRect.width) * 100;
    const y = (clickY / imgRect.height) * 100;
    
    // 限制在 0-100 范围内
    state.pickerX = Math.max(0, Math.min(100, x));
    state.pickerY = Math.max(0, Math.min(100, y));
    
    console.log('Click position:', { clickX, clickY, x: state.pickerX, y: state.pickerY });
    console.log('Image rect:', { left: imgRect.left, top: imgRect.top, width: imgRect.width, height: imgRect.height });
    
    updatePickerMarker();
}

function enterRangeStep() {
    state.pickerStep = 2;
    
    document.getElementById('pickerTip').style.display = 'none';
    document.getElementById('rangeTip').style.display = 'block';
    document.getElementById('pickerRangeSvg').style.display = 'block';
    document.getElementById('rangeInfo').style.display = 'block';
    
    updateRangePicker();
}

function updateRangePicker() {
    const svg = document.getElementById('pickerRangeSvg');
    const sector = document.getElementById('pickerSector');
    const centerLine = document.getElementById('pickerCenterLine');
    const centerDot = document.getElementById('pickerCenterDot');
    const handle1 = document.getElementById('pickerHandle1');
    const handle2 = document.getElementById('pickerHandle2');
    const mapImage = document.getElementById('pickerMapImage');
    
    // 使用图片的实际显示尺寸，而不是 SVG 的容器尺寸
    const imgRect = mapImage.getBoundingClientRect();
    const width = imgRect.width;
    const height = imgRect.height;
    
    // 设置 SVG 的尺寸与图片一致
    svg.style.width = width + 'px';
    svg.style.height = height + 'px';
    
    // 计算图片在容器中的偏移量（因为图片是居中显示的）
    const container = document.getElementById('mapPickerArea');
    const containerRect = container.getBoundingClientRect();
    const offsetX = imgRect.left - containerRect.left;
    const offsetY = imgRect.top - containerRect.top;
    
    // 设置 SVG 的位置与图片一致
    svg.style.left = offsetX + 'px';
    svg.style.top = offsetY + 'px';
    
    // 设置 viewBox 使 SVG 坐标系统与图片尺寸匹配
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    
    // 摄像头位置（百分比转像素）
    const cx = (state.pickerX / 100) * width;
    const cy = (state.pickerY / 100) * height;
    
    // 扇形半径
    const radius = Math.min(width, height) * 0.25;
    
    // 计算角度（转换为弧度，0度朝上）
    const centerAngle = (state.pickerDirection - 90) * Math.PI / 180;
    const halfRange = (state.pickerRange / 2) * Math.PI / 180;
    
    const angle1 = centerAngle - halfRange;
    const angle2 = centerAngle + halfRange;
    
    // 计算扇形路径
    const x1 = cx + radius * Math.cos(angle1);
    const y1 = cy + radius * Math.sin(angle1);
    const x2 = cx + radius * Math.cos(angle2);
    const y2 = cy + radius * Math.sin(angle2);
    
    // 绘制扇形
    const largeArc = state.pickerRange > 180 ? 1 : 0;
    sector.setAttribute('d', `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} Z`);
    
    // 中心方向线
    const lineEndX = cx + radius * Math.cos(centerAngle);
    const lineEndY = cy + radius * Math.sin(centerAngle);
    centerLine.setAttribute('x1', cx);
    centerLine.setAttribute('y1', cy);
    centerLine.setAttribute('x2', lineEndX);
    centerLine.setAttribute('y2', lineEndY);
    
    // 中心点
    centerDot.setAttribute('cx', cx);
    centerDot.setAttribute('cy', cy);
    
    // 手柄位置
    handle1.setAttribute('cx', x1);
    handle1.setAttribute('cy', y1);
    handle2.setAttribute('cx', x2);
    handle2.setAttribute('cy', y2);
    
    // 更新显示
    document.getElementById('directionValue').textContent = Math.round(state.pickerDirection);
    document.getElementById('rangeValue').textContent = Math.round(state.pickerRange);
}

function setupRangePickerEvents() {
    const svg = document.getElementById('pickerRangeSvg');
    const handle1 = document.getElementById('pickerHandle1');
    const handle2 = document.getElementById('pickerHandle2');
    const centerDot = document.getElementById('pickerCenterDot');
    
    // 手柄1拖拽
    handle1.addEventListener('mousedown', (e) => startDrag(e, 'handle1'));
    handle1.addEventListener('touchstart', (e) => startDrag(e, 'handle1'));
    
    // 手柄2拖拽
    handle2.addEventListener('mousedown', (e) => startDrag(e, 'handle2'));
    handle2.addEventListener('touchstart', (e) => startDrag(e, 'handle2'));
    
    // 中心点拖拽（调整方向）
    centerDot.addEventListener('mousedown', (e) => startDrag(e, 'center'));
    centerDot.addEventListener('touchstart', (e) => startDrag(e, 'center'));
    
    // 全局拖拽事件
    document.addEventListener('mousemove', onDrag);
    document.addEventListener('mouseup', endDrag);
    document.addEventListener('touchmove', onDrag);
    document.addEventListener('touchend', endDrag);
}

function startDrag(e, handle) {
    e.preventDefault();
    e.stopPropagation();
    state.isDraggingHandle = true;
    state.dragHandle = handle;
}

function onDrag(e) {
    if (!state.isDraggingHandle || state.pickerStep !== 2) return;
    
    e.preventDefault();
    
    const svg = document.getElementById('pickerRangeSvg');
    const rect = svg.getBoundingClientRect();
    
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    
    const width = svg.clientWidth;
    const height = svg.clientHeight;
    
    const cx = (state.pickerX / 100) * width;
    const cy = (state.pickerY / 100) * height;
    
    const dx = clientX - rect.left - cx;
    const dy = clientY - rect.top - cy;
    
    // 计算角度（0度朝上，顺时针增加）
    let angle = Math.atan2(dy, dx) * 180 / Math.PI + 90;
    if (angle < 0) angle += 360;
    
    if (state.dragHandle === 'center') {
        // 调整中心方向 - 直接设置为鼠标指向的角度
        state.pickerDirection = Math.round(angle);
    } else if (state.dragHandle === 'handle1') {
        // 调整边界1 - 计算与中心方向的夹角
        let diff = state.pickerDirection - angle;
        // 规范化到 -180 到 180 范围
        while (diff > 180) diff -= 360;
        while (diff < -180) diff += 360;
        // 范围是两侧的总和
        let newRange = Math.abs(diff) * 2;
        state.pickerRange = Math.max(30, Math.min(180, newRange));
    } else if (state.dragHandle === 'handle2') {
        // 调整边界2 - 计算与中心方向的夹角
        let diff = angle - state.pickerDirection;
        // 规范化到 -180 到 180 范围
        while (diff > 180) diff -= 360;
        while (diff < -180) diff += 360;
        // 范围是两侧的总和
        let newRange = Math.abs(diff) * 2;
        state.pickerRange = Math.max(30, Math.min(180, newRange));
    }
    
    updateRangePicker();
}

function endDrag() {
    state.isDraggingHandle = false;
    state.dragHandle = null;
}

function updatePickerMarker() {
    const marker = document.getElementById('pickerMarker');
    const coords = document.getElementById('pickerCoords');
    const mapImage = document.getElementById('pickerMapImage');
    const container = document.getElementById('mapPickerArea');
    
    // 获取图片和容器的尺寸
    const imgRect = mapImage.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    
    // 计算图片在容器中的偏移量
    const offsetX = imgRect.left - containerRect.left;
    const offsetY = imgRect.top - containerRect.top;
    
    // 计算标记点在容器中的实际位置（考虑图片偏移）
    const markerX = offsetX + (state.pickerX / 100) * imgRect.width;
    const markerY = offsetY + (state.pickerY / 100) * imgRect.height;
    
    // 使用像素定位而不是百分比
    marker.style.left = `${markerX}px`;
    marker.style.top = `${markerY}px`;
    marker.style.display = 'block';
    
    coords.textContent = `坐标: X: ${state.pickerX.toFixed(1)}%, Y: ${state.pickerY.toFixed(1)}%`;
}

async function confirmMapPosition() {
    if (!state.tempCameraData && !state.isEditingCamera) {
        if (state.pickerX === 50 && state.pickerY === 50) {
            alert('请先在地图上点击选择位置！');
            return;
        }
        
        // 如果还在第1步，自动进入第2步
        if (state.pickerStep === 1) {
            enterRangeStep();
            return;
        }
        
        const id = state.cameras.length > 0 ? Math.max(...state.cameras.map(c => c.id)) + 1 : 1;
        
        alert('✅ 位置和观测范围已设置！现在填写点位信息。\n\n点击确定继续...');
        
        const name = prompt('1/4 - 请输入点位名称：', `点位${id}`);
        if (name === null || !name.trim()) {
            alert('添加已取消');
            closeMapPicker();
            return;
        }
        
        // 使用选项选择室内/室外
        const indoorOutdoor = await showOptionModal('2/4 - 请选择室内或室外', ['室内', '室外'], '室内');
        if (indoorOutdoor === null) {
            alert('添加已取消');
            closeMapPicker();
            return;
        }
        
        // 使用选项选择楼层
        const floor = await showOptionModal('3/4 - 请选择楼层', ['1层', '2层', '3层', '4层', '5层'], '1层');
        if (floor === null) {
            alert('添加已取消');
            closeMapPicker();
            return;
        }
        
        // 使用选项选择位置
        const location = await showOptionModal('4/4 - 请选择具体位置', 
            ['南门', '正门', '共建楼', '连心桥', '博闻楼', '艺美楼', '竞芳楼', '操场', '科技楼', '其他'], 
            '正门');
        if (location === null) {
            alert('添加已取消');
            closeMapPicker();
            return;
        }
        
        // 使用可视化设置的方向和范围
        const direction = state.pickerDirection;
        const range = state.pickerRange;
        
        const description = prompt('请输入描述（可选，直接点击确定跳过）：', '');
        if (description === null) {
            alert('添加已取消');
            closeMapPicker();
            return;
        }
        
        const newCamera = {
            id: id,
            name: name.trim(),
            location: location.trim() || '未指定',
            indoorOutdoor: indoorOutdoor,
            floor: floor.trim() || '1层',
            x: state.pickerX,
            y: state.pickerY,
            direction: direction,
            range: range,
            description: description.trim(),
            images: []
        };
        
        state.cameras.push(newCamera);
        storage.saveCameras(state.cameras);
        loadCameras();
        renderSettingsPage();
        alert('✅ 添加成功！');
    } else if (state.isEditingCamera && state.tempCameraData) {
        const camera = state.cameras.find(c => c.id === state.tempCameraData.id);
        if (!camera) {
            alert('未找到该点位！');
            closeMapPicker();
            return;
        }
        
        // 如果还在第1步，自动进入第2步
        if (state.pickerStep === 1) {
            enterRangeStep();
            return;
        }
        
        alert('✅ 位置和观测范围已更新！现在编辑点位信息。\n\n点击确定继续...');
        
        const name = prompt('1/4 - 请输入点位名称：', camera.name);
        if (name === null) {
            alert('编辑已取消');
            closeMapPicker();
            return;
        }
        if (!name.trim()) {
            alert('点位名称不能为空！');
            closeMapPicker();
            return;
        }
        
        const indoorOutdoorInput = prompt('2/4 - 请选择室内或室外：\n输入 "室内" 或 "室外"', camera.indoorOutdoor || '室内');
        if (indoorOutdoorInput === null) {
            alert('编辑已取消');
            closeMapPicker();
            return;
        }
        const indoorOutdoor = (indoorOutdoorInput.trim() === '室外' ? '室外' : '室内');
        
        const floor = prompt('3/4 - 请输入楼层：', camera.floor);
        if (floor === null) {
            alert('编辑已取消');
            closeMapPicker();
            return;
        }
        
        const location = prompt('4/4 - 请输入位置：', camera.location);
        if (location === null) {
            alert('编辑已取消');
            closeMapPicker();
            return;
        }
        
        // 使用可视化设置的方向和范围
        const direction = state.pickerDirection;
        const range = state.pickerRange;
        
        const description = prompt('请输入描述（可选，直接点击确定跳过）：', camera.description || '');
        if (description === null) {
            alert('编辑已取消');
            closeMapPicker();
            return;
        }
        
        camera.name = name.trim();
        camera.indoorOutdoor = indoorOutdoor;
        camera.floor = floor.trim() || camera.floor;
        camera.location = location.trim() || camera.location;
        camera.x = state.pickerX;
        camera.y = state.pickerY;
        camera.direction = direction;
        camera.range = range;
        camera.description = description.trim();
        
        storage.saveCameras(state.cameras);
        loadCameras();
        renderSettingsPage();
        alert('✅ 保存成功！');
    }
    
    closeMapPicker();
}

// 修改 addCamera 函数使用地图选择器
function addCamera() {
    openMapPicker(false, null);
}

// 修改 editCamera 函数，添加地图选择按钮
function editCamera(id) {
    try {
        const camera = state.cameras.find(c => c.id === id);
        if (!camera) {
            alert('未找到该点位！');
            return;
        }
        
        const useMapPicker = confirm('是否要修改位置？\n\n点击确定：先在地图上选择新位置\n点击取消：只修改信息不改变位置');
        
        if (useMapPicker) {
            state.tempCameraData = { ...camera };
            openMapPicker(true, state.tempCameraData);
            return;
        }
        
        const name = prompt('1/4 - 请输入点位名称：', camera.name);
        if (name === null) return;
        if (!name.trim()) {
            alert('点位名称不能为空！');
            return;
        }
        
        const indoorOutdoorInput = prompt('2/4 - 请选择室内或室外：\n输入 "室内" 或 "室外"', camera.indoorOutdoor || '室内');
        if (indoorOutdoorInput === null) return;
        const indoorOutdoor = (indoorOutdoorInput.trim() === '室外' ? '室外' : '室内');
        
        const floor = prompt('3/4 - 请输入楼层：', camera.floor);
        if (floor === null) return;
        
        const location = prompt('4/4 - 请输入位置：', camera.location);
        if (location === null) return;
        
        const description = prompt('请输入描述（可选，直接点击确定跳过）：', camera.description || '');
        if (description === null) return;
        
        camera.name = name.trim();
        camera.indoorOutdoor = indoorOutdoor;
        camera.floor = floor.trim() || camera.floor;
        camera.location = location.trim() || camera.location;
        camera.description = description.trim();
        
        storage.saveCameras(state.cameras);
        loadCameras();
        renderSettingsPage();
        alert('✅ 保存成功！');
    } catch (error) {
        console.error('编辑点位失败:', error);
        alert('编辑失败，请重试');
    }
}

// 删除摄像头
function deleteCamera(id) {
    if (!confirm('确定要删除这个点位吗？')) {
        return;
    }
    
    state.cameras = state.cameras.filter(c => c.id !== id);
    storage.saveCameras(state.cameras);
    loadCameras();
    renderSettingsPage();
    alert('✅ 删除成功！');
}

// 打开图片管理器
function openImageManager(cameraId) {
    const camera = state.cameras.find(c => c.id === cameraId);
    if (!camera) {
        alert('未找到该点位！');
        return;
    }
    
    state.currentImageCamera = camera;
    document.getElementById('imageManagerModal').style.display = 'block';
    renderImageManager();
}

// 关闭图片管理器
function closeImageManager() {
    document.getElementById('imageManagerModal').style.display = 'none';
    state.currentImageCamera = null;
}

// 导出数据
function exportData() {
    const data = {
        version: '1.0',
        exportTime: new Date().toISOString(),
        cameras: state.cameras
    };
    
    const jsonStr = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement('a');
    a.href = url;
    a.download = `摄像头点位数据_${new Date().toLocaleDateString().replace(/\//g, '-')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    alert('数据导出成功！\n\n文件已下载，可以将此文件分享给其他人导入使用。');
}

// 导入数据
function importData(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    if (!confirm('导入数据将覆盖当前所有点位数据，是否继续？')) {
        event.target.value = '';
        return;
    }
    
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const data = JSON.parse(e.target.result);
            
            // 验证数据格式
            if (!data.cameras || !Array.isArray(data.cameras)) {
                throw new Error('数据格式错误：缺少摄像头数据');
            }
            
            // 验证每个摄像头数据
            const validCameras = data.cameras.filter(camera => {
                return camera.id && camera.name && 
                       typeof camera.x === 'number' && 
                       typeof camera.y === 'number';
            });
            
            if (validCameras.length === 0) {
                throw new Error('没有找到有效的摄像头数据');
            }
            
            // 更新数据
            state.cameras = validCameras;
            storage.saveCameras(state.cameras);
            
            // 刷新显示
            filterCameras('indoorOutdoor', state.indoorOutdoorFilter);
            renderCameraList();
            
            alert(`数据导入成功！\n\n共导入 ${validCameras.length} 个点位。`);
        } catch (err) {
            alert('导入失败：' + err.message);
            console.error('导入错误:', err);
        }
        event.target.value = '';
    };
    reader.onerror = () => {
        alert('读取文件失败');
        event.target.value = '';
    };
    reader.readAsText(file);
}

// 渲染图片管理器
function renderImageManager() {
    const camera = state.currentImageCamera;
    const title = document.getElementById('imageManagerTitle');
    const list = document.getElementById('imageList');
    const storageFill = document.getElementById('storageFill');
    const storageText = document.getElementById('storageText');
    
    if (!camera) return;
    
    if (title) title.textContent = `${camera.name} - 图片管理`;
    
    // 更新存储空间显示
    if (storageFill && storageText) {
        const storageInfo = getStorageInfo();
        storageFill.style.width = `${storageInfo.percent}%`;
        storageText.textContent = `存储空间: ${(storageInfo.used / 1024 / 1024).toFixed(2)} MB / ${(storageInfo.max / 1024 / 1024).toFixed(2)} MB (${storageInfo.percent}%)`;
        
        // 根据使用情况改变颜色
        storageFill.classList.remove('warning', 'danger');
        if (storageInfo.percent > 80) {
            storageFill.classList.add('danger');
        } else if (storageInfo.percent > 60) {
            storageFill.classList.add('warning');
        }
    }
    
    if (!list) return;
    
    if (camera.images && camera.images.length > 0) {
        list.innerHTML = camera.images.map((img, index) => `
            <div class="image-item">
                <img src="${img}" class="image-thumb" onclick="previewImage('${img}')">
                <button class="image-delete" onclick="deleteImage(${index})">×</button>
            </div>
        `).join('');
    } else {
        list.innerHTML = '<div class="no-images">暂无图片</div>';
    }
}

// 压缩图片 - 优化版本，更小的体积
function compressImage(base64, maxWidth = 600, maxHeight = 600, quality = 0.5) {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            let width = img.width;
            let height = img.height;
            
            // 计算缩放比例
            if (width > maxWidth || height > maxHeight) {
                const ratio = Math.min(maxWidth / width, maxHeight / height);
                width *= ratio;
                height *= ratio;
            }
            
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            
            const ctx = canvas.getContext('2d');
            
            // 使用更好的图像质量设置
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            
            // 填充白色背景（避免透明PNG变黑）
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, width, height);
            
            ctx.drawImage(img, 0, 0, width, height);
            
            // 压缩为 JPEG，质量降低到0.5以节省空间
            const compressed = canvas.toDataURL('image/jpeg', quality);
            resolve(compressed);
        };
        img.src = base64;
    });
}

// 计算存储使用情况
function getStorageInfo() {
    try {
        const data = localStorage.getItem(storage.STORAGE_KEY);
        const used = data ? data.length * 2 : 0; // UTF-16 编码
        const max = 5 * 1024 * 1024; // 5MB
        return {
            used: used,
            max: max,
            remaining: max - used,
            percent: Math.round((used / max) * 100)
        };
    } catch (e) {
        return { used: 0, max: 5 * 1024 * 1024, remaining: 5 * 1024 * 1024, percent: 0 };
    }
}

// 处理图片上传
async function handleImageUpload(event) {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    
    const camera = state.currentImageCamera;
    if (!camera) return;
    
    // 获取存储信息
    const storageInfo = getStorageInfo();
    const estimatedSize = files.length * 200 * 1024; // 预估每张图片200KB（压缩后）
    
    // 检查空间是否充足
    if (estimatedSize > storageInfo.remaining) {
        alert(`存储空间不足！\n\n已使用: ${(storageInfo.used / 1024 / 1024).toFixed(2)} MB / ${(storageInfo.max / 1024 / 1024).toFixed(2)} MB (${storageInfo.percent}%)\n\n建议：\n1. 删除一些旧图片\n2. 本次少上传一些图片\n3. 清除浏览器缓存后重试`);
        document.getElementById('imageInput').value = '';
        return;
    }
    
    // 如果空间紧张，给出警告
    if (storageInfo.remaining < 1 * 1024 * 1024) {
        if (!confirm(`存储空间紧张！\n\n已使用: ${storageInfo.percent}%\n剩余空间可能不足以保存所有图片。\n\n是否继续上传？`)) {
            document.getElementById('imageInput').value = '';
            return;
        }
    }
    
    let processedCount = 0;
    const totalFiles = files.length;
    let successCount = 0;
    let failedCount = 0;
    const titleEl = document.getElementById('imageManagerTitle');
    
    for (const file of Array.from(files)) {
        try {
            // 检查文件大小，如果太大给出提示
            if (file.size > 5 * 1024 * 1024) {
                console.warn(`图片 ${file.name} 较大 (${(file.size / 1024 / 1024).toFixed(2)}MB)，压缩可能需要一些时间`);
            }
            
            const base64 = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = (e) => resolve(e.target.result);
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });
            
            // 压缩图片
            const compressed = await compressImage(base64);
            
            // 检查压缩后大小
            const compressedSize = Math.ceil(compressed.length * 0.75); // base64 大约是原始大小的 4/3
            
            if (!camera.images) camera.images = [];
            camera.images.push(compressed);
            successCount++;
            
            console.log(`图片 ${file.name} 压缩完成: ${(file.size / 1024).toFixed(1)}KB → ${(compressedSize / 1024).toFixed(1)}KB`);
        } catch (err) {
            console.error('处理图片失败:', file.name, err);
            failedCount++;
        }
        processedCount++;
        
        // 更新进度
        if (titleEl) titleEl.textContent = `${camera.name} - 图片管理 (${processedCount}/${totalFiles})`;
    }
    
    // 保存数据
    const saved = storage.saveCameras(state.cameras);
    if (saved) {
        renderImageManager();
        const newStorageInfo = getStorageInfo();
        
        let msg = `成功添加 ${successCount} 张图片！`;
        if (failedCount > 0) {
            msg += `\n${failedCount} 张图片处理失败。`;
        }
        msg += `\n\n存储使用情况: ${newStorageInfo.percent}%`;
        
        if (newStorageInfo.percent > 80) {
            msg += '\n\n⚠️ 存储空间即将用尽，建议删除一些旧图片！';
        }
        
        alert(msg);
    }
    
    // 清空 input
    document.getElementById('imageInput').value = '';
}

// 删除图片
function deleteImage(index) {
    if (!confirm('确定要删除这张图片吗？')) return;
    
    const camera = state.currentImageCamera;
    if (!camera || !camera.images) return;
    
    camera.images.splice(index, 1);
    storage.saveCameras(state.cameras);
    renderImageManager();
}

// 预览图片（单张）
function previewImage(src) {
    // 创建临时数组用于单张图片预览
    state.viewerImages = [src];
    state.viewerCurrentIndex = 0;
    state.viewerScale = 1;
    state.viewerTranslateX = 0;
    state.viewerTranslateY = 0;
    
    renderImageViewer();
    document.getElementById('imageViewerModal').style.display = 'flex';
}

// 关闭图片查看器
function closeImageViewer() {
    document.getElementById('imageViewerModal').style.display = 'none';
    state.viewerImages = [];
    state.viewerCurrentIndex = 0;
    state.viewerScale = 1;
}

// 打开图片查看器（用于详情页）
function openImageViewer(cameraId, imageIndex) {
    const camera = state.cameras.find(c => c.id === cameraId);
    if (!camera || !camera.images || camera.images.length === 0) return;
    
    state.viewerImages = camera.images;
    state.viewerCurrentIndex = imageIndex;
    state.viewerScale = 1;
    state.viewerTranslateX = 0;
    state.viewerTranslateY = 0;
    
    renderImageViewer();
    document.getElementById('imageViewerModal').style.display = 'flex';
}

// 渲染图片查看器
function renderImageViewer() {
    const container = document.getElementById('imageViewerArea');
    const counter = document.getElementById('imageViewerCounter');
    const zoomScale = document.getElementById('viewerZoomScale');
    const viewerImage = document.getElementById('viewerImage');
    const prevBtn = document.getElementById('viewerPrevBtn');
    const nextBtn = document.getElementById('viewerNextBtn');
    
    if (counter) counter.textContent = `${state.viewerCurrentIndex + 1} / ${state.viewerImages.length}`;
    if (zoomScale) zoomScale.textContent = `${Math.round(state.viewerScale * 100)}%`;
    
    if (viewerImage) {
        viewerImage.src = state.viewerImages[state.viewerCurrentIndex];
        viewerImage.style.transform = `translate(${state.viewerTranslateX}px, ${state.viewerTranslateY}px) scale(${state.viewerScale})`;
    }
    
    // 控制导航按钮显示
    if (prevBtn) {
        prevBtn.classList.toggle('hidden', state.viewerCurrentIndex === 0);
    }
    if (nextBtn) {
        nextBtn.classList.toggle('hidden', state.viewerCurrentIndex === state.viewerImages.length - 1);
    }
}

// 查看器上一张
function viewerPrev() {
    if (state.viewerCurrentIndex > 0) {
        state.viewerCurrentIndex--;
        state.viewerScale = 1;
        state.viewerTranslateX = 0;
        state.viewerTranslateY = 0;
        renderImageViewer();
    }
}

// 查看器下一张
function viewerNext() {
    if (state.viewerCurrentIndex < state.viewerImages.length - 1) {
        state.viewerCurrentIndex++;
        state.viewerScale = 1;
        state.viewerTranslateX = 0;
        state.viewerTranslateY = 0;
        renderImageViewer();
    }
}

// 查看器放大
function zoomInImage() {
    state.viewerScale = Math.min(3, state.viewerScale * 1.2);
    renderImageViewer();
}

// 查看器缩小
function zoomOutImage() {
    state.viewerScale = Math.max(0.5, state.viewerScale / 1.2);
    renderImageViewer();
}

// 重置图片缩放
function resetImageZoom() {
    state.viewerScale = 1;
    state.viewerTranslateX = 0;
    state.viewerTranslateY = 0;
    renderImageViewer();
}

// 开始查看器拖拽
function startViewerDrag(e) {
    e.preventDefault();
    state.viewerIsDragging = true;
    state.viewerDragStartX = e.touches ? e.touches[0].clientX : e.clientX;
    state.viewerDragStartY = e.touches ? e.touches[0].clientY : e.clientY;
    state.viewerDragStartTime = Date.now();
    
    document.addEventListener('mousemove', onViewerDrag);
    document.addEventListener('mouseup', endViewerDrag);
    document.addEventListener('touchmove', onViewerDrag);
    document.addEventListener('touchend', endViewerDrag);
}

// 查看器拖拽中
function onViewerDrag(e) {
    if (!state.viewerIsDragging) return;
    e.preventDefault();
    
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    
    const deltaX = clientX - state.viewerDragStartX;
    const deltaY = clientY - state.viewerDragStartY;
    
    // 如果缩放为1（原始大小），启用左右滑动切换图片
    if (state.viewerScale === 1) {
        // 只响应水平滑动
        state.viewerTranslateX = deltaX;
    } else {
        // 缩放状态下，正常拖拽图片
        state.viewerTranslateX += deltaX;
        state.viewerTranslateY += deltaY;
    }
    
    state.viewerDragStartX = clientX;
    state.viewerDragStartY = clientY;
    
    renderImageViewer();
}

// 结束查看器拖拽
function endViewerDrag(e) {
    const clientX = e.changedTouches ? e.changedTouches[0].clientX : e.clientX;
    const dragDuration = Date.now() - state.viewerDragStartTime;
    const dragDistance = clientX - state.viewerDragStartX;
    
    state.viewerIsDragging = false;
    document.removeEventListener('mousemove', onViewerDrag);
    document.removeEventListener('mouseup', endViewerDrag);
    document.removeEventListener('touchmove', onViewerDrag);
    document.removeEventListener('touchend', endViewerDrag);
    
    // 如果缩放为1，检测滑动切换
    if (state.viewerScale === 1) {
        const swipeThreshold = 50; // 滑动阈值
        
        if (Math.abs(dragDistance) > swipeThreshold && dragDuration < 300) {
            // 快速滑动，切换图片
            if (dragDistance > 0) {
                viewerPrev(); // 向右滑，显示上一张
            } else {
                viewerNext(); // 向左滑，显示下一张
            }
        } else {
            // 滑动距离不够，恢复原位
            state.viewerTranslateX = 0;
            renderImageViewer();
        }
    }
}

// 地图加载成功
function onMapLoad() {
    console.log('Map loaded successfully');
    state.mapLoaded = true;
    const errorTip = document.getElementById('mapErrorTip');
    if (errorTip) errorTip.style.display = 'none';
}

// 地图加载失败
function onMapError() {
    console.error('Map failed to load');
    state.mapLoaded = false;
    const errorTip = document.getElementById('mapErrorTip');
    if (errorTip) errorTip.style.display = 'block';
}

// 缩放功能
function zoomIn() {
    state.mapScale = Math.min(3, state.mapScale * 1.2);
    updateMapTransform();
}

function zoomOut() {
    state.mapScale = Math.max(0.5, state.mapScale / 1.2);
    updateMapTransform();
}

function resetZoom() {
    state.mapScale = 1;
    state.mapTranslateX = 0;
    state.mapTranslateY = 0;
    updateMapTransform();
}

function updateMapTransform() {
    const mapImage = document.getElementById('mapImage');
    const markers = document.getElementById('markersContainer');
    const rangeOverlay = document.getElementById('rangeOverlay');
    
    const transform = `translate(${state.mapTranslateX}px, ${state.mapTranslateY}px) scale(${state.mapScale})`;
    
    if (mapImage) mapImage.style.transform = transform;
    if (markers) markers.style.transform = transform;
    if (rangeOverlay) rangeOverlay.style.transform = transform;
    
    const zoomScale = document.getElementById('zoomScale');
    if (zoomScale) zoomScale.textContent = state.mapScale.toFixed(1) + 'x';
    
    const resetBtn = document.getElementById('resetBtn');
    if (resetBtn) {
        resetBtn.style.display = (state.mapScale !== 1 || state.mapTranslateX !== 0 || state.mapTranslateY !== 0) ? 'block' : 'none';
    }
}

// 返回按钮
function goBack() {
    document.getElementById('settingsModal').style.display = 'none';
    document.getElementById('homePage').style.display = 'block';
    loadCameras();
}

// 关闭预览
function closePreview(event) {
    if (event && event.target !== event.currentTarget) return;
    document.getElementById('previewModal').style.display = 'none';
}

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', init);

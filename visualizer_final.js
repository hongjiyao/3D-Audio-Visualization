class MusicVisualizer {
    static CONSTANTS = {
        MAX_FILE_SIZE: 100 * 1024 * 1024,
        FFT_SIZE: 256,
        SMOOTHING_TIME_CONSTANT: 0.8,
        PARTICLE_COUNT: 3000,
        BACKGROUND_PARTICLE_COUNT: 3000,
        DEFAULT_CAMERA_DISTANCE: 60,
        DEFAULT_CAMERA_SPEED: 0.3
    };

    static COLORS = {
        BACKGROUND: 0x000005,
        FOG: 0x000005,
        AMBIENT_LIGHT: 0x404040,
        POINT_LIGHT: 0xffffff,
        POINT_LIGHT_2: 0x00ffff,
        POINT_LIGHT_3: 0xff00ff,
        POINT_LIGHT_4: 0xffff00
    };

    constructor() {
        this.audioContext = null;
        this.analyser = null;
        this.source = null;
        this.audioElement = null;
        this.audioUrl = null;
        this.dataArray = null;
        this.scene = null;
        this.camera = null;
        this.renderer = null;
        this.visualizerMode = 'circular';
        this.isInitialized = false;
        this.animationId = null;
        this.visualizerObjects = [];
        this.cameraRotate = true;
        this.backgroundParticles = null;
        this.raycaster = new THREE.Raycaster();
        this.mouse = new THREE.Vector2();
        this.hoveredObject = null;
        this.clock = new THREE.Clock();
        this.cameraSpeed = MusicVisualizer.CONSTANTS.DEFAULT_CAMERA_SPEED;
        this.showParticles = true;
        this.showShadows = true;
        
        this.cameraDistance = MusicVisualizer.CONSTANTS.DEFAULT_CAMERA_DISTANCE;
        this.cameraAngle = 0;
        this.isDragging = false;
        this.previousMousePosition = new THREE.Vector2();
        this.glowEffects = [];
        this.rippleEffects = [];
        this.pulseEffects = [];
        this.showGlow = true;
        this.showRipple = true;
        this.showPulse = true;
        
        this.tempColor = new THREE.Color();
        this.tempEmissiveColor = new THREE.Color();
        
        this.config = {
            camera: {
                minDistance: 20,
                maxDistance: 150,
                defaultDistance: 60,
                minSpeed: 0.1,
                maxSpeed: 1.0,
                defaultSpeed: 0.3,
                fov: 75,
                near: 0.1,
                far: 1000
            },
            audio: {
                fftSize: 256,
                smoothingTimeConstant: 0.8,
                maxFileSize: 50 * 1024 * 1024,
                validTypes: ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg', 'audio/m4a', 'audio/x-m4a', 'audio/aac']
            },
            renderer: {
                maxPixelRatio: 2,
                shadowMapType: THREE.PCFSoftShadowMap,
                toneMapping: THREE.ACESFilmicToneMapping,
                toneMappingExposure: 1.2
            },
            effects: {
                glowLife: 1.5,
                rippleLife: 1.0,
                pulseThreshold: 150
            },
            performance: {
                low: {
                    particleCount: 500,
                    segments: 32,
                    shadowMapSize: 512
                },
                medium: {
                    particleCount: 1500,
                    segments: 64,
                    shadowMapSize: 1024
                },
                high: {
                    particleCount: 3000,
                    segments: 128,
                    shadowMapSize: 2048
                }
            }
        };
        
        // 星系可视化参数配置
        this.galaxyConfig = {
            armCount: 4,               // 旋臂数量
            starsPerArm: 1000,         // 每个旋臂的粒子数量
            rotationSpeed: 1.0,         // 旋转速度倍数
            glowIntensity: 1.0,         // 光晕强度
            colorScheme: 'blue',        // 颜色方案
            particleSize: 1.0,          // 粒子大小倍数
            armThickness: 1.0,          // 旋臂厚度
            densityGradient: 1.5,       // 密度梯度强度
            gravityStrength: 1.0,       // 引力强度
            showCenter: true,           // 是否显示中心球体
            centerSize: 1.0,            // 中心球体大小倍数
            centerBrightness: 1.0       // 中心球体亮度倍数
        };
        
        this.performanceLevel = 'medium';
        this.detectPerformance();
        
        this.init();
    }
    
    init() {
        if (!this.checkBrowserCompatibility()) {
            return;
        }
        this.setupEventListeners();
        this.setupThreeJS();
        this.animate();
    }

    getSafeDataIndex(index, dataArray) {
        return Math.max(0, Math.min(index, dataArray.length - 1));
    }

    createMaterial(options) {
        const defaults = {
            color: 0xffffff,
            emissive: 0x000000,
            metalness: 0.5,
            roughness: 0.5,
            clearcoat: 0,
            clearcoatRoughness: 0,
            reflectivity: 0.5,
            wireframe: false,
            transparent: false,
            opacity: 1,
            vertexColors: false
        };
        return new THREE.MeshPhysicalMaterial({ ...defaults, ...options });
    }

    updateMaterialColor(material, hue, value, lerpFactor = 0.1) {
        this.tempColor.setHSL(hue, 0.9, 0.6);
        this.tempEmissiveColor.setHSL(hue, 0.9, 0.3);
        if (material.color) {
            material.color.lerp(this.tempColor, lerpFactor);
        }
        if (material.emissive) {
            material.emissive.lerp(this.tempEmissiveColor, lerpFactor);
        }
    }

    updateObjectScale(object, value, maxScale = 3) {
        const scale = 1 + (value / 255) * maxScale;
        object.scale.setScalar(scale);
    }
    
    detectPerformance() {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        
        if (!gl) {
            this.performanceLevel = 'low';
            return;
        }
        
        const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
        const renderer = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : '';
        const vendor = debugInfo ? gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL) : '';
        
        const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
        const isLowEnd = renderer.toLowerCase().includes('intel') && !renderer.toLowerCase().includes('iris');
        
        if (isMobile || isLowEnd) {
            this.performanceLevel = 'low';
        } else if (renderer.toLowerCase().includes('nvidia') || renderer.toLowerCase().includes('amd') || renderer.toLowerCase().includes('radeon')) {
            this.performanceLevel = 'high';
        } else {
            this.performanceLevel = 'medium';
        }
        
        console.log('Performance Level:', this.performanceLevel);
    }
    
    checkBrowserCompatibility() {
        if (!window.HTMLCanvasElement) {
            this.updateStatus('您的浏览器不支持Canvas');
            console.error('Canvas not supported');
            return false;
        }
        
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        if (!gl) {
            this.updateStatus('您的浏览器不支持WebGL');
            console.error('WebGL not supported');
            return false;
        }
        
        const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
        if (debugInfo) {
            const vendor = gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL);
            const renderer = gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL);
            console.log('WebGL Vendor:', vendor);
            console.log('WebGL Renderer:', renderer);
        }
        
        if (!(window.AudioContext || window.webkitAudioContext)) {
            this.updateStatus('您的浏览器不支持Web Audio API');
            console.error('Web Audio API not supported');
            return false;
        }
        
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        if (!audioContext.createAnalyser) {
            this.updateStatus('您的浏览器不支持音频分析');
            console.error('AnalyserNode not supported');
            return false;
        }
        audioContext.close();
        
        if (!window.requestAnimationFrame) {
            this.updateStatus('您的浏览器不支持动画');
            console.error('requestAnimationFrame not supported');
            return false;
        }
        
        try {
            eval('class Test {}');
            eval('const test = () => {}');
            eval('const arr = [1, 2, 3]; const obj = { ...arr }');
        } catch (e) {
            this.updateStatus('您的浏览器版本过旧，请升级');
            console.error('ES6 not supported');
            return false;
        }
        
        return true;
    }
    
    setupEventListeners() {
        const audioFileInput = document.getElementById('audioFile');
        const playBtn = document.getElementById('playBtn');
        const pauseBtn = document.getElementById('pauseBtn');
        const stopBtn = document.getElementById('stopBtn');
        const modeSelect = document.getElementById('visualizerMode');
        const cameraRotateCheckbox = document.getElementById('cameraRotate');
        const showParticlesCheckbox = document.getElementById('showParticles');
        const showShadowsCheckbox = document.getElementById('showShadows');
        const cameraSpeedSlider = document.getElementById('cameraSpeed');
        const cameraDistanceSlider = document.getElementById('cameraDistance');
        const showGlowCheckbox = document.getElementById('showGlow');
        const showRippleCheckbox = document.getElementById('showRipple');
        const showPulseCheckbox = document.getElementById('showPulse');
        
        audioFileInput.addEventListener('change', (e) => this.handleFileSelect(e));
        playBtn.addEventListener('click', () => this.play());
        pauseBtn.addEventListener('click', () => this.pause());
        stopBtn.addEventListener('click', () => this.stop());
        modeSelect.addEventListener('change', (e) => this.changeMode(e.target.value));
        cameraRotateCheckbox.addEventListener('change', (e) => this.cameraRotate = e.target.checked);
        showParticlesCheckbox.addEventListener('change', (e) => {
            this.showParticles = e.target.checked;
            if (this.backgroundParticles) {
                this.backgroundParticles.visible = this.showParticles;
            }
        });
        showShadowsCheckbox.addEventListener('change', (e) => {
            this.showShadows = e.target.checked;
            this.renderer.shadowMap.enabled = this.showShadows;
            this.visualizerObjects.forEach(obj => {
                if (obj.material) {
                    obj.material.needsUpdate = true;
                }
            });
        });
        cameraSpeedSlider.addEventListener('input', (e) => this.cameraSpeed = parseFloat(e.target.value));
        cameraDistanceSlider.addEventListener('input', (e) => this.cameraDistance = parseFloat(e.target.value));
        showGlowCheckbox.addEventListener('change', (e) => this.showGlow = e.target.checked);
        showRippleCheckbox.addEventListener('change', (e) => this.showRipple = e.target.checked);
        showPulseCheckbox.addEventListener('change', (e) => this.showPulse = e.target.checked);
        
        window.addEventListener('resize', () => this.onWindowResize());
        window.addEventListener('wheel', (e) => this.onWheel(e));
        window.addEventListener('keydown', (e) => this.onKeyDown(e));
        window.addEventListener('click', (e) => this.onClick(e));
        
        const canvas = document.getElementById('visualizer');
        canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
        canvas.addEventListener('mousemove', (e) => this.onMouseMove(e));
        canvas.addEventListener('mouseup', (e) => this.onMouseUp(e));
        canvas.addEventListener('touchstart', (e) => this.onTouchStart(e));
        canvas.addEventListener('touchmove', (e) => this.onTouchMove(e));
        canvas.addEventListener('touchend', (e) => this.onTouchEnd(e));
    }
    
    setupThreeJS() {
        try {
            const canvas = document.getElementById('visualizer');
            
            if (!canvas) {
                throw new Error('Canvas element not found');
            }
            
            this.scene = new THREE.Scene();
            this.scene.background = new THREE.Color(MusicVisualizer.COLORS.BACKGROUND);
            this.scene.fog = new THREE.FogExp2(MusicVisualizer.COLORS.FOG, 0.006);
            this.scene.fog.density = 0.006;
            
            this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
            this.camera.position.set(0, 20, MusicVisualizer.CONSTANTS.DEFAULT_CAMERA_DISTANCE);
            this.camera.lookAt(0, 0, 0);
            
            this.renderer = new THREE.WebGLRenderer({ 
                canvas, 
                antialias: true,
                alpha: true,
                powerPreference: 'high-performance'
            });
            this.renderer.setSize(window.innerWidth, window.innerHeight);
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
            this.renderer.shadowMap.enabled = true;
            this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
            this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
            this.renderer.toneMappingExposure = 1.2;
            this.renderer.outputEncoding = THREE.sRGBEncoding;
            
            this.addLights();
            this.createBackgroundParticles();
            this.createInitialVisualizer();
        } catch (error) {
            console.error('Error in setupThreeJS:', error);
            this.updateStatus('3D渲染初始化失败，请检查浏览器兼容性');
            this.showErrorToUser('3D渲染初始化失败，请使用支持WebGL的现代浏览器');
        }
    }
    
    addLights() {
        const ambientLight = new THREE.AmbientLight(MusicVisualizer.COLORS.AMBIENT_LIGHT, 0.6);
        this.scene.add(ambientLight);
        
        const pointLight = new THREE.PointLight(MusicVisualizer.COLORS.POINT_LIGHT, 1.2, 150);
        pointLight.position.set(0, 30, 30);
        pointLight.castShadow = true;
        this.scene.add(pointLight);
        
        const pointLight2 = new THREE.PointLight(MusicVisualizer.COLORS.POINT_LIGHT_2, 1.0, 150);
        pointLight2.position.set(30, 20, 30);
        pointLight2.castShadow = true;
        this.scene.add(pointLight2);
        
        const pointLight3 = new THREE.PointLight(MusicVisualizer.COLORS.POINT_LIGHT_3, 0.8, 150);
        pointLight3.position.set(-30, 20, 30);
        pointLight3.castShadow = true;
        this.scene.add(pointLight3);
        
        const pointLight4 = new THREE.PointLight(MusicVisualizer.COLORS.POINT_LIGHT_4, 0.6, 150);
        pointLight4.position.set(0, -10, -30);
        pointLight4.castShadow = true;
        this.scene.add(pointLight4);
        
        const spotLight = new THREE.SpotLight(0xffffff, 0.8, 0, Math.PI / 4, 0.5, 1);
        spotLight.position.set(0, 50, 50);
        spotLight.castShadow = true;
        this.scene.add(spotLight);
        
        const hemisphereLight = new THREE.HemisphereLight(0xffffff, 0x444444, 0.4);
        this.scene.add(hemisphereLight);
    }
    
    createBackgroundParticles() {
        const particleCount = MusicVisualizer.CONSTANTS.BACKGROUND_PARTICLE_COUNT;
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(particleCount * 3);
        const colors = new Float32Array(particleCount * 3);
        const sizes = new Float32Array(particleCount);
        
        for (let i = 0; i < particleCount; i++) {
            const i3 = i * 3;
            const radius = 100 + Math.random() * 100;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            
            positions[i3] = radius * Math.sin(phi) * Math.cos(theta);
            positions[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
            positions[i3 + 2] = radius * Math.cos(phi);
            
            const color = new THREE.Color().setHSL(Math.random() * 0.2 + 0.5, 0.6, 0.5);
            colors[i3] = color.r;
            colors[i3 + 1] = color.g;
            colors[i3 + 2] = color.b;
            
            sizes[i] = Math.random() * 1.5 + 0.5;
        }
        
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
        
        const material = new THREE.PointsMaterial({
            size: 0.8,
            vertexColors: true,
            transparent: true,
            opacity: 0.4,
            sizeAttenuation: true,
            blending: THREE.AdditiveBlending
        });
        
        this.backgroundParticles = new THREE.Points(geometry, material);
        this.scene.add(this.backgroundParticles);
    }
    
    onClick(event) {
        if (this.hoveredObject) {
            this.createClickEffect(this.hoveredObject);
            this.createRippleEffect(this.hoveredObject);
        }
    }
    
    createClickEffect(object) {
        const geometry = new THREE.SphereGeometry(0.5, 16, 16);
        const material = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 1
        });
        const sphere = new THREE.Mesh(geometry, material);
        sphere.position.copy(object.position);
        sphere.userData = { 
            isEffect: true, 
            life: 1, 
            originalScale: 1 
        };
        this.scene.add(sphere);
        this.visualizerObjects.push(sphere);
        
        this.createGlowEffect(object);
    }
    
    createGlowEffect(object) {
        const texture = this.createGlowTexture();
        const material = new THREE.SpriteMaterial({
            map: texture,
            color: 0x00ffff,
            transparent: true,
            opacity: 0.6,
            blending: THREE.AdditiveBlending
        });
        const sprite = new THREE.Sprite(material);
        sprite.position.copy(object.position);
        sprite.scale.set(3, 3, 1);
        sprite.userData = { isEffect: true, life: 1.5 };
        this.scene.add(sprite);
        this.glowEffects.push(sprite);
    }
    
    createGlowTexture() {
        const canvas = document.createElement('canvas');
        canvas.width = 64;
        canvas.height = 64;
        const context = canvas.getContext('2d');
        const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
        gradient.addColorStop(0, 'rgba(0, 255, 255, 0.8)');
        gradient.addColorStop(0.3, 'rgba(0, 255, 255, 0.4)');
        gradient.addColorStop(0.6, 'rgba(0, 255, 255, 0.1)');
        gradient.addColorStop(1, 'rgba(0, 255, 255, 0)');
        context.fillStyle = gradient;
        context.fillRect(0, 0, 64, 64);
        return new THREE.CanvasTexture(canvas);
    }
    
    createRippleEffect(object) {
        const ringGeometry = new THREE.RingGeometry(0.5, 1, 32);
        const ringMaterial = new THREE.MeshBasicMaterial({
            color: 0x00ffff,
            transparent: true,
            opacity: 0.8,
            side: THREE.DoubleSide
        });
        const ring = new THREE.Mesh(ringGeometry, ringMaterial);
        ring.position.copy(object.position);
        ring.rotation.x = Math.PI / 2;
        ring.userData = { isEffect: true, life: 1, scale: 1 };
        this.scene.add(ring);
        this.rippleEffects.push(ring);
    }
    
    createPulseEffect(object) {
        const pulseGeometry = new THREE.SphereGeometry(0.3, 16, 16);
        const pulseMaterial = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.5
        });
        const pulse = new THREE.Mesh(pulseGeometry, pulseMaterial);
        pulse.position.copy(object.position);
        pulse.userData = { isEffect: true, life: 1, scale: 1 };
        this.scene.add(pulse);
        this.pulseEffects.push(pulse);
    }
    
    onWheel(event) {
        event.preventDefault();
        const delta = event.deltaY * -0.001;
        this.cameraDistance = Math.max(20, Math.min(150, this.cameraDistance + delta));
        this.updateCameraPosition();
    }
    
    onKeyDown(event) {
        switch(event.key.toLowerCase()) {
            case 'w':
                this.camera.position.z -= 2;
                break;
            case 's':
                this.camera.position.z += 2;
                break;
            case 'a':
                this.camera.position.x -= 2;
                break;
            case 'd':
                this.camera.position.x += 2;
                break;
            case 'arrowup':
                this.camera.position.y += 2;
                break;
            case 'arrowdown':
                this.camera.position.y -= 2;
                break;
            case ' ':
                if (this.audioElement) {
                    if (this.audioElement.paused) {
                        this.play();
                    } else {
                        this.pause();
                    }
                }
                break;
            case '+':
                this.cameraSpeed = Math.min(1.0, this.cameraSpeed + 0.1);
                break;
            case '-':
                this.cameraSpeed = Math.max(0.1, this.cameraSpeed - 0.1);
                break;
        }
    }
    
    onMouseDown(event) {
        this.isDragging = true;
        this.previousMousePosition.set(event.clientX, event.clientY);
    }
    
    onMouseMove(event) {
        this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
        
        if (this.isDragging) {
            const deltaX = event.clientX - this.previousMousePosition.x;
            const deltaY = event.clientY - this.previousMousePosition.y;
            
            this.cameraAngle -= deltaX * 0.005;
            this.cameraDistance = Math.max(20, Math.min(150, this.cameraDistance - deltaY * 0.1));
            
            this.updateCameraPosition();
            this.previousMousePosition.set(event.clientX, event.clientY);
        }
    }
    
    onMouseUp(event) {
        this.isDragging = false;
    }
    
    onTouchStart(event) {
        if (event.touches.length === 1) {
            this.isDragging = true;
            this.previousMousePosition.set(event.touches[0].clientX, event.touches[0].clientY);
        }
    }
    
    onTouchMove(event) {
        if (this.isDragging && event.touches.length === 1) {
            const deltaX = event.touches[0].clientX - this.previousMousePosition.x;
            const deltaY = event.touches[0].clientY - this.previousMousePosition.y;
            
            this.cameraAngle -= deltaX * 0.005;
            this.cameraDistance = Math.max(20, Math.min(150, this.cameraDistance - deltaY * 0.1));
            
            this.updateCameraPosition();
            this.previousMousePosition.set(event.touches[0].clientX, event.touches[0].clientY);
        }
    }
    
    onTouchEnd(event) {
        this.isDragging = false;
    }
    
    // 设置星系控件事件监听

    

    

    
    updateCameraPosition() {
        const x = Math.cos(this.cameraAngle) * this.cameraDistance;
        const z = Math.sin(this.cameraAngle) * this.cameraDistance;
        const y = 20 + Math.sin(this.clock.getElapsedTime() * 0.5) * 10;
        
        this.camera.position.x += (x - this.camera.position.x) * 0.1;
        this.camera.position.z += (z - this.camera.position.z) * 0.1;
        this.camera.position.y += (y - this.camera.position.y) * 0.1;
        this.camera.lookAt(0, 0, 0);
    }
    
    createInitialVisualizer() {
        this.clearVisualizerObjects();
        
        switch(this.visualizerMode) {
            case 'circular':
                this.createCircularVisualizer();
                break;
            case 'sphere':
                this.createSphereVisualizer();
                break;
            case 'particles':
                this.createParticleVisualizer();
                break;
            case 'wave':
                this.createWaveVisualizer();
                break;
            case 'cubes':
                this.createCubeMatrixVisualizer();
                break;
            case 'ringwave':
                this.createRingWaveVisualizer();
                break;
            case 'galaxy':
                this.createGalaxyVisualizer();
                break;
            case 'polyhedra':
                this.createPolyhedraVisualizer();
                break;
            case 'tunnel':
                this.createTunnelVisualizer();
                break;
        }
    }
    
    clearVisualizerObjects() {
        this.visualizerObjects.forEach(obj => {
            this.scene.remove(obj);
            this.disposeObject(obj);
        });
        this.visualizerObjects = [];
        
        this.glowEffects.forEach(glow => {
            this.scene.remove(glow);
            this.disposeObject(glow);
        });
        this.glowEffects = [];
        
        this.rippleEffects.forEach(ripple => {
            this.scene.remove(ripple);
            this.disposeObject(ripple);
        });
        this.rippleEffects = [];
        
        this.pulseEffects.forEach(pulse => {
            this.scene.remove(pulse);
            this.disposeObject(pulse);
        });
        this.pulseEffects = [];
    }
    
    createCircularVisualizer() {
        const barCount = 64;
        const radius = 20;
        
        for (let i = 0; i < barCount; i++) {
            const angle = (i / barCount) * Math.PI * 2;
            const hue = (i / barCount + 0.5) % 1;
            const geometry = new THREE.BoxGeometry(0.5, 1, 0.5);
            const material = new THREE.MeshPhysicalMaterial({
                color: new THREE.Color().setHSL(hue, 0.9, 0.6),
                emissive: new THREE.Color().setHSL(hue, 0.9, 0.3),
                metalness: 0.85,
                roughness: 0.15,
                clearcoat: 0.7,
                clearcoatRoughness: 0.1,
                reflectivity: 0.95,
                transparent: true,
                opacity: 0.9
            });
            
            const bar = new THREE.Mesh(geometry, material);
            bar.position.x = Math.cos(angle) * radius;
            bar.position.z = Math.sin(angle) * radius;
            bar.rotation.y = -angle;
            bar.castShadow = true;
            bar.receiveShadow = true;
            
            bar.userData = { angle, index: i, hue };
            this.scene.add(bar);
            this.visualizerObjects.push(bar);
        }
        
        const centerGeometry = new THREE.SphereGeometry(3, 64, 64);
        const centerMaterial = new THREE.MeshPhysicalMaterial({
            color: 0x00ffff,
            emissive: 0x008888,
            emissiveIntensity: 2,
            metalness: 0.95,
            roughness: 0.05,
            clearcoat: 1.0,
            clearcoatRoughness: 0.05,
            reflectivity: 1.0,
            wireframe: true,
            transparent: true,
            opacity: 0.95
        });
        const centerSphere = new THREE.Mesh(centerGeometry, centerMaterial);
        centerSphere.castShadow = true;
        centerSphere.userData = { isCenter: true };
        this.scene.add(centerSphere);
        this.visualizerObjects.push(centerSphere);
    }
    
    createSphereVisualizer() {
        const geometry = new THREE.SphereGeometry(15, 64, 64);
        const positions = geometry.attributes.position.array;
        const colors = new Float32Array(positions.length);
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        
        const material = new THREE.MeshPhysicalMaterial({
            color: 0x00ff88,
            emissive: 0x002211,
            metalness: 0.85,
            roughness: 0.15,
            clearcoat: 0.7,
            clearcoatRoughness: 0.1,
            reflectivity: 0.9,
            wireframe: true,
            transparent: true,
            opacity: 0.8,
            vertexColors: true
        });
        
        const sphere = new THREE.Mesh(geometry, material);
        sphere.userData = { originalPositions: positions.slice(), isSphere: true };
        sphere.castShadow = true;
        this.scene.add(sphere);
        this.visualizerObjects.push(sphere);
        
        const innerGeometry = new THREE.SphereGeometry(8, 32, 32);
        const innerMaterial = new THREE.MeshPhysicalMaterial({
            color: 0xff00ff,
            emissive: 0x440044,
            metalness: 0.9,
            roughness: 0.1,
            clearcoat: 0.8,
            clearcoatRoughness: 0.05,
            reflectivity: 0.95,
            wireframe: true
        });
        const innerSphere = new THREE.Mesh(innerGeometry, innerMaterial);
        innerSphere.userData = { isInnerSphere: true };
        innerSphere.castShadow = true;
        this.scene.add(innerSphere);
        this.visualizerObjects.push(innerSphere);
    }
    
    createParticleVisualizer() {
        const perfConfig = this.config.performance[this.performanceLevel];
        let baseParticleCount = perfConfig.particleCount;
        // 动态增加粒子数量上限，支持更多粒子
        baseParticleCount = Math.max(baseParticleCount, 3000);
        
        const geometry = new THREE.BufferGeometry();
        const particleCount = baseParticleCount;
        
        // 添加更多属性数组
        const positions = new Float32Array(particleCount * 3);
        const colors = new Float32Array(particleCount * 3);
        const sizes = new Float32Array(particleCount);
        const velocities = new Float32Array(particleCount * 3);
        const ages = new Float32Array(particleCount);
        const lifetimes = new Float32Array(particleCount);
        const opacities = new Float32Array(particleCount);
        const trajectoryTypes = new Float32Array(particleCount); // 0: basic, 1: spiral, 2: wave, 3: orbit
        const phases = new Float32Array(particleCount);
        
        for (let i = 0; i < particleCount; i++) {
            const i3 = i * 3;
            
            // 分层系统：前景、中景、背景
            const layer = Math.random();
            let radius, speedFactor, sizeFactor, opacityFactor;
            
            if (layer < 0.33) {
                // 前景：更近、更大、更亮
                radius = 15 + Math.random() * 15;
                speedFactor = 1.5;
                sizeFactor = 2;
                opacityFactor = 0.8;
            } else if (layer < 0.66) {
                // 中景
                radius = 30 + Math.random() * 20;
                speedFactor = 1.0;
                sizeFactor = 1.5;
                opacityFactor = 0.6;
            } else {
                // 背景：更远、更小、更暗
                radius = 50 + Math.random() * 30;
                speedFactor = 0.5;
                sizeFactor = 1.0;
                opacityFactor = 0.4;
            }
            
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            
            // 初始位置
            positions[i3] = radius * Math.sin(phi) * Math.cos(theta);
            positions[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
            positions[i3 + 2] = radius * Math.cos(phi);
            
            // 随机轨迹类型
            trajectoryTypes[i] = Math.floor(Math.random() * 4);
            
            // 随机相位
            phases[i] = Math.random() * Math.PI * 2;
            
            // 丰富的颜色初始化
            const hue = Math.random();
            const saturation = 0.7 + Math.random() * 0.3;
            const lightness = 0.4 + Math.random() * 0.4;
            const color = new THREE.Color().setHSL(hue, saturation, lightness);
            colors[i3] = color.r;
            colors[i3 + 1] = color.g;
            colors[i3 + 2] = color.b;
            
            // 更大的粒子大小范围
            sizes[i] = (Math.random() * 2 + 0.5) * sizeFactor;
            
            // 初始不透明度
            opacities[i] = Math.random() * 0.5 + 0.3;
            
            // 生命周期
            ages[i] = Math.random() * 100;
            lifetimes[i] = 80 + Math.random() * 120;
            
            // 初始速度，根据层调整
            velocities[i3] = (Math.random() - 0.5) * 0.03 * speedFactor;
            velocities[i3 + 1] = (Math.random() - 0.5) * 0.03 * speedFactor;
            velocities[i3 + 2] = (Math.random() - 0.5) * 0.03 * speedFactor;
        }
        
        // 设置几何体属性
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
        geometry.setAttribute('opacity', new THREE.BufferAttribute(opacities, 1));
        
        // 增强的材质设置
        const material = new THREE.PointsMaterial({
            size: 1,
            vertexColors: true,
            transparent: true,
            opacity: 0.8,
            sizeAttenuation: true,
            blending: THREE.AdditiveBlending, // 发光混合模式
            depthWrite: false,
            alphaTest: 0.1,
            fog: true
        });
        
        const particles = new THREE.Points(geometry, material);
        
        // 存储更多粒子属性
        particles.userData = {
            originalPositions: positions.slice(),
            velocities,
            ages,
            lifetimes,
            trajectoryTypes,
            phases,
            baseParticleCount: baseParticleCount,
            targetParticleCount: baseParticleCount,
            audioIntensity: 0
        };
        
        this.scene.add(particles);
        this.visualizerObjects.push(particles);
    }
    
    handleFileSelect(event) {
        try {
            const file = event.target.files[0];
            if (!file) return;
            
            const validExtensions = ['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac'];
            const fileExtension = file.name.toLowerCase().substring(file.name.lastIndexOf('.'));
            if (!validExtensions.includes(fileExtension)) {
                this.updateStatus('不支持的音频格式');
                console.error('Invalid file extension:', fileExtension);
                return;
            }
            
            const validTypes = ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg', 'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/flac'];
            if (!validTypes.includes(file.type)) {
                this.updateStatus('不支持的音频格式');
                console.error('Invalid file type:', file.type);
                return;
            }
            
            if (file.size > MusicVisualizer.CONSTANTS.MAX_FILE_SIZE) {
                this.updateStatus(`音频文件过大 (最大${MusicVisualizer.CONSTANTS.MAX_FILE_SIZE / 1024 / 1024}MB)`);
                console.error('File too large:', file.size);
                return;
            }
            
            if (file.size === 0) {
                this.updateStatus('文件为空');
                console.error('Empty file');
                return;
            }
            
            const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
            if (safeFileName !== file.name) {
                this.updateStatus('文件名包含非法字符');
                console.error('Unsafe filename:', file.name);
                return;
            }
            
            this.updateStatus('加载音频中...');
            
            if (this.audioElement) {
                this.audioElement.pause();
                this.audioElement = null;
            }
            
            if (this.audioUrl) {
                URL.revokeObjectURL(this.audioUrl);
                this.audioUrl = null;
            }
            
            if (this.source) {
                this.source.disconnect();
                this.source = null;
            }
            
            this.audioElement = new Audio();
            this.audioUrl = URL.createObjectURL(file);
            this.audioElement.src = this.audioUrl;
            this.audioElement.crossOrigin = 'anonymous';
            
            this.audioElement.addEventListener('ended', () => {
                this.updateStatus('播放结束');
            });
            
            this.audioElement.addEventListener('canplaythrough', () => {
                this.setupAudioContext();
                this.updateStatus('准备就绪');
            });
            
            this.audioElement.addEventListener('error', (e) => {
                this.updateStatus('音频加载失败');
                console.error('Audio error:', e);
            });
        } catch (error) {
            console.error('Error in handleFileSelect:', error);
            this.updateStatus('文件选择失败');
        }
    }
    
    setupAudioContext() {
        try {
            if (this.isInitialized) {
                if (this.source) {
                    this.source.disconnect();
                }
            } else {
                this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
                this.analyser = this.audioContext.createAnalyser();
                this.analyser.fftSize = MusicVisualizer.CONSTANTS.FFT_SIZE;
                this.analyser.smoothingTimeConstant = MusicVisualizer.CONSTANTS.SMOOTHING_TIME_CONSTANT;
                
                const bufferLength = this.analyser.frequencyBinCount;
                this.dataArray = new Uint8Array(bufferLength);
                
                this.isInitialized = true;
            }
            
            if (!this.source) {
                this.source = this.audioContext.createMediaElementSource(this.audioElement);
                this.source.connect(this.analyser);
                this.analyser.connect(this.audioContext.destination);
            }
        } catch (error) {
            console.error('Error in setupAudioContext:', error);
            this.updateStatus('音频上下文设置失败');
        }
    }
    
    play() {
        if (!this.audioElement) {
            this.updateStatus('请先选择音频文件');
            return;
        }
        
        if (this.audioContext && this.audioContext.state === 'suspended') {
            this.audioContext.resume();
        }
        
        try {
            if (this.audioElement.ended || this.audioElement.currentTime >= this.audioElement.duration) {
                this.audioElement.currentTime = 0;
            }
            this.audioElement.play();
            this.updateStatus('播放中');
        } catch (error) {
            console.error('Error playing audio:', error);
            this.updateStatus('播放失败');
        }
    }
    
    pause() {
        if (this.audioElement) {
            this.audioElement.pause();
            this.updateStatus('已暂停');
        }
    }
    
    stop() {
        if (this.audioElement) {
            this.audioElement.pause();
            this.audioElement.currentTime = 0;
            this.updateStatus('已停止');
        }
    }
    
    changeMode(mode) {
        if (this.visualizerMode === mode) return;
        
        const oldMode = this.visualizerMode;
        this.visualizerMode = mode;
        
        this.transitionMode(oldMode, mode);
    }
    
    transitionMode(oldMode, newMode) {
        const oldObjects = [...this.visualizerObjects];
        
        oldObjects.forEach(obj => {
            if (obj.material) {
                const targetOpacity = 0;
                const fadeOut = setInterval(() => {
                    obj.material.opacity -= 0.1;
                    if (obj.material.opacity <= 0) {
                        clearInterval(fadeOut);
                        this.scene.remove(obj);
                    }
                }, 30);
            }
        });
        
        setTimeout(() => {
            this.createInitialVisualizer();
            
            const newObjects = this.visualizerObjects.filter(obj => !oldObjects.includes(obj));
            newObjects.forEach(obj => {
                if (obj.material) {
                    obj.material.opacity = 0;
                    const fadeIn = setInterval(() => {
                        obj.material.opacity += 0.1;
                        if (obj.material.opacity >= 1) {
                            clearInterval(fadeIn);
                            obj.material.opacity = 1;
                        }
                    }, 30);
                }
            });
        }, 300);
    }
    
    updateStatus(text) {
        document.getElementById('status').textContent = text;
    }
    
    showErrorToUser(message) {
        const errorDiv = document.createElement('div');
        errorDiv.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            background: rgba(255, 0, 0, 0.9);
            color: white;
            padding: 20px;
            border-radius: 10px;
            z-index: 10000;
            max-width: 400px;
            text-align: center;
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
        `;
        errorDiv.textContent = message;
        document.body.appendChild(errorDiv);
        
        setTimeout(() => {
            if (document.body.contains(errorDiv)) {
                document.body.removeChild(errorDiv);
            }
        }, 5000);
    }
    
    animate() {
        try {
            this.animationId = requestAnimationFrame(() => this.animate());
            
            if (this.analyser && this.audioElement && !this.audioElement.paused && this.dataArray) {
                this.analyser.getByteFrequencyData(this.dataArray);
                this.updateVisualizer();
                this.updatePulseEffects();
            }
            
            this.updateBackgroundParticles();
            this.updateInteraction();
            this.updateEffects();
            this.updateCamera();
            this.renderer.render(this.scene, this.camera);
        } catch (error) {
            console.error('Error in animate loop:', error);
            if (this.animationId) {
                cancelAnimationFrame(this.animationId);
                this.animationId = null;
            }
            this.updateStatus('渲染循环出错，已停止');
        }
    }
    
    updateBackgroundParticles() {
        if (!this.backgroundParticles) return;
        
        const time = this.clock.getElapsedTime();
        this.backgroundParticles.rotation.y += 0.0002;
        this.backgroundParticles.rotation.x += 0.0001;
        
        if (this.analyser && this.audioElement && !this.audioElement.paused && this.dataArray) {
            const average = this.dataArray.reduce((a, b) => a + b, 0) / this.dataArray.length;
            const scale = 1 + (average / 255) * 0.3;
            this.backgroundParticles.scale.lerp(new THREE.Vector3(scale, scale, scale), 0.05);
        }
    }
    
    updateInteraction() {
        try {
            this.raycaster.setFromCamera(this.mouse, this.camera);
            const intersects = this.raycaster.intersectObjects(this.visualizerObjects.filter(obj => !obj.userData.isEffect));
            
            if (intersects.length > 0) {
                const object = intersects[0].object;
                
                if (this.hoveredObject !== object) {
                    if (this.hoveredObject) {
                        this.hoveredObject.material.emissiveIntensity = this.hoveredObject.userData.originalEmissive || 0.2;
                    }
                    
                    this.hoveredObject = object;
                    object.userData.originalEmissive = object.material.emissiveIntensity;
                    object.material.emissiveIntensity = 1.0;
                }
            } else {
                if (this.hoveredObject) {
                    this.hoveredObject.material.emissiveIntensity = this.hoveredObject.userData.originalEmissive || 0.2;
                    this.hoveredObject = null;
                }
            }
        } catch (error) {
            console.error('Error in updateInteraction:', error);
        }
    }
    
    updateEffects() {
        if (this.showGlow) {
            this.updateGlowEffects();
        }
        if (this.showRipple) {
            this.updateRippleEffects();
        }
        if (this.showPulse) {
            this.updatePulseEffects();
        }
        this.updateClickEffects();
    }
    
    updateClickEffects() {
        const clickEffects = this.visualizerObjects.filter(obj => obj.userData.isEffect && obj.userData.life !== undefined);
        
        clickEffects.forEach(effect => {
            effect.userData.life -= 0.03;
            effect.scale.multiplyScalar(1.08);
            effect.material.opacity = effect.userData.life;
            
            if (effect.userData.life <= 0) {
                this.scene.remove(effect);
                if (effect.geometry) effect.geometry.dispose();
                if (effect.material) effect.material.dispose();
            }
        });
        
        this.visualizerObjects = this.visualizerObjects.filter(obj => !obj.userData.isEffect || obj.userData.life > 0);
    }
    
    updateGlowEffects() {
        this.glowEffects.forEach(glow => {
            glow.userData.life -= 0.02;
            glow.scale.multiplyScalar(1.02);
            glow.material.opacity = glow.userData.life;
            
            if (glow.userData.life <= 0) {
                this.scene.remove(glow);
                if (glow.material) glow.material.dispose();
                if (glow.material.map) glow.material.map.dispose();
            }
        });
        
        this.glowEffects = this.glowEffects.filter(glow => glow.userData.life > 0);
    }
    
    updateRippleEffects() {
        this.rippleEffects.forEach(ripple => {
            ripple.userData.life -= 0.02;
            ripple.scale.multiplyScalar(1.05);
            ripple.material.opacity = ripple.userData.life;
            ripple.rotation.z += 0.1;
            
            if (ripple.userData.life <= 0) {
                this.scene.remove(ripple);
                if (ripple.geometry) ripple.geometry.dispose();
                if (ripple.material) ripple.material.dispose();
            }
        });
        
        this.rippleEffects = this.rippleEffects.filter(ripple => ripple.userData.life > 0);
    }
    
    updatePulseEffects() {
        if (this.analyser && this.audioElement && !this.audioElement.paused && this.dataArray) {
            const average = this.dataArray.reduce((a, b) => a + b, 0) / this.dataArray.length;
            const beatThreshold = 150;
            
            if (average > beatThreshold) {
                this.pulseEffects.forEach(pulse => {
                    pulse.userData.scale = 1 + (average / 255) * 2;
                    pulse.material.opacity = 0.5 * (average / 255);
                });
            }
        }
    }
    
    updateCamera() {
        if (this.cameraRotate) {
            this.updateCameraPosition();
        }
    }
    
    updateVisualizer() {
        switch(this.visualizerMode) {
            case 'circular':
                this.updateCircularVisualizer();
                break;
            case 'sphere':
                this.updateSphereVisualizer();
                break;
            case 'particles':
                this.updateParticleVisualizer();
                break;
            case 'wave':
                this.updateWaveVisualizer();
                break;
            case 'cubes':
                this.updateCubeMatrixVisualizer();
                break;
            case 'ringwave':
                this.updateRingWaveVisualizer();
                break;
            case 'galaxy':
                this.updateGalaxyVisualizer();
                break;
            case 'polyhedra':
                this.updatePolyhedraVisualizer();
                break;
            case 'tunnel':
                this.updateTunnelVisualizer();
                break;
        }
    }
    
    updateCircularVisualizer() {
        if (!this.dataArray || this.dataArray.length === 0) return;
        
        const bars = this.visualizerObjects.filter(obj => obj.userData.angle !== undefined);
        const centerSphere = this.visualizerObjects.find(obj => obj.userData.isCenter);
        
        if (!bars.length || !centerSphere) return;
        
        const time = this.clock.getElapsedTime();
        
        bars.forEach((bar, index) => {
            const dataIndex = Math.floor((index / bars.length) * this.dataArray.length);
            const safeDataIndex = this.getSafeDataIndex(dataIndex, this.dataArray);
            const value = this.dataArray[safeDataIndex] / 255;
            
            const targetHeight = 1 + value * 20;
            bar.scale.y += (targetHeight - bar.scale.y) * 0.15;
            bar.position.y = bar.scale.y / 2;
            
            const hue = (bar.userData.hue + value * 0.3) % 1;
            this.updateMaterialColor(bar.material, hue, value, 0.15);
            bar.material.emissiveIntensity = 0.5 + value * 1.5;
        });
        
        if (centerSphere) {
            const average = this.dataArray.reduce((a, b) => a + b, 0) / this.dataArray.length;
            const pulseScale = 1 + (average / 255) * 0.6;
            const pulseSpeed = 0.02 + (average / 255) * 0.03;
            
            centerSphere.scale.lerp(new THREE.Vector3(pulseScale, pulseScale, pulseScale), 0.1);
            centerSphere.rotation.y += pulseSpeed;
            centerSphere.rotation.x += pulseSpeed * 0.5;
            
            const pulseHue = (time * 0.1) % 1;
            this.updateMaterialColor(centerSphere.material, pulseHue, 0.5, 0.05);
            centerSphere.material.emissiveIntensity = 2 + Math.sin(time * 3) * 1;
        }
    }
    
    updateSphereVisualizer() {
        if (!this.dataArray || this.dataArray.length === 0) return;
        
        const sphere = this.visualizerObjects.find(obj => obj.userData.isSphere);
        const innerSphere = this.visualizerObjects.find(obj => obj.userData.isInnerSphere);
        
        if (!sphere || !sphere.userData.originalPositions) return;
        
        const time = this.clock.getElapsedTime();
        
        const positions = sphere.geometry.attributes.position.array;
        const originalPositions = sphere.userData.originalPositions;
        const colors = sphere.geometry.attributes.color.array;
        
        for (let i = 0; i < positions.length; i += 3) {
            const dataIndex = Math.floor((i / positions.length) * this.dataArray.length);
            const safeDataIndex = this.getSafeDataIndex(dataIndex, this.dataArray);
            const value = this.dataArray[safeDataIndex] / 255;
            
            if (!isNaN(value)) {
                const scale = 1 + value * 0.6;
                const waveOffset = Math.sin(time * 2 + i * 0.01) * value * 2;
                
                if (!isNaN(scale) && !isNaN(waveOffset)) {
                    positions[i] = originalPositions[i] * scale + waveOffset;
                    positions[i + 1] = originalPositions[i + 1] * scale + waveOffset;
                    positions[i + 2] = originalPositions[i + 2] * scale + waveOffset;
                }
                
                const hue = (i / positions.length + value * 0.3) % 1;
                this.tempColor.setHSL(hue, 0.9, 0.6);
                colors[i] = this.tempColor.r;
                colors[i + 1] = this.tempColor.g;
                colors[i + 2] = this.tempColor.b;
            }
        }
        
        sphere.geometry.attributes.position.needsUpdate = true;
        sphere.geometry.attributes.color.needsUpdate = true;
        sphere.rotation.y += 0.005;
        sphere.rotation.x += 0.002;
        
        const average = this.dataArray.reduce((a, b) => a + b, 0) / this.dataArray.length;
        const breathAmplitude = 0.3 + (average / 255) * 0.4;
        const breathScale = 1 + Math.sin(time * 2) * breathAmplitude;
        const hue = (average / 255) * 0.3;
        
        sphere.scale.setScalar(breathScale);
        this.updateMaterialColor(sphere.material, hue, 0.5, 0.08);
        sphere.material.emissiveIntensity = 0.8 + Math.sin(time * 2.5) * 0.8;
        
        if (innerSphere) {
            const scale = 1 + (average / 255) * 0.4 * breathScale;
            innerSphere.scale.setScalar(scale);
            innerSphere.rotation.y -= 0.01;
            innerSphere.rotation.x += 0.005;
            
            const innerHue = (average / 255 + 0.5) % 1;
            this.updateMaterialColor(innerSphere.material, innerHue, 0.5, 0.05);
            innerSphere.material.emissiveIntensity = 1.2 + Math.sin(time * 2.5) * 0.6;
        }
    }
    
    updateParticleVisualizer() {
        if (!this.dataArray || this.dataArray.length === 0) return;
        
        const particles = this.visualizerObjects.find(obj => obj.userData.velocities);
        
        if (!particles) return;
        
        // 帧率监控和动态更新
        const currentTime = performance.now();
        if (!particles.userData.lastFrameTime) {
            particles.userData.lastFrameTime = currentTime;
            particles.userData.frameCount = 0;
            particles.userData.avgFrameTime = 16; // 默认60fps
        }
        
        const deltaTime = currentTime - particles.userData.lastFrameTime;
        particles.userData.lastFrameTime = currentTime;
        particles.userData.frameCount++;
        
        // 每60帧更新一次平均帧率
        if (particles.userData.frameCount % 60 === 0) {
            particles.userData.avgFrameTime = deltaTime;
        }
        
        // 根据帧率调整更新质量
        const frameTimeThreshold = 16; // 60fps
        const qualityFactor = Math.min(1, frameTimeThreshold / particles.userData.avgFrameTime);
        const updateStep = Math.max(1, Math.floor(3 / qualityFactor)); // 根据帧率调整更新间隔
        
        const geometry = particles.geometry;
        const positions = geometry.attributes.position.array;
        const originalPositions = particles.userData.originalPositions;
        const colors = geometry.attributes.color.array;
        const sizes = geometry.attributes.size.array;
        const velocities = particles.userData.velocities;
        const ages = particles.userData.ages;
        const lifetimes = particles.userData.lifetimes;
        const trajectoryTypes = particles.userData.trajectoryTypes;
        const phases = particles.userData.phases;
        const time = this.clock.getElapsedTime();
        
        // 计算音频强度
        const audioIntensity = this.dataArray.reduce((a, b) => a + b, 0) / this.dataArray.length / 255;
        particles.userData.audioIntensity = audioIntensity;
        
        // 动态调整粒子数量目标
        const baseCount = particles.userData.baseParticleCount;
        const targetCount = Math.floor(baseCount + audioIntensity * 2000);
        particles.userData.targetParticleCount = Math.min(targetCount, baseCount * 2);
        
        // 计算当前应更新的粒子数量
        const totalParticles = positions.length / 3;
        const currentUpdateCount = Math.min(totalParticles, particles.userData.targetParticleCount);
        
        // 动态更新质量：根据帧率和距离调整更新频率
        for (let i = 0; i < positions.length; i += 3 * updateStep) {
            const i1 = Math.floor(i / 3);
            
            // 只更新当前应更新的粒子数量
            if (i1 >= currentUpdateCount) continue;
            
            const dataIndex = Math.floor((i1 / currentUpdateCount) * this.dataArray.length);
            const safeDataIndex = this.getSafeDataIndex(dataIndex, this.dataArray);
            const value = this.dataArray[safeDataIndex] / 255;
            
            // 更新粒子年龄
            ages[i1] += 0.5;
            
            // 粒子生命周期管理
            let lifeProgress = ages[i1] / lifetimes[i1];
            let sizeScale = 1;
            let opacity = 1;
            
            if (lifeProgress < 0.1) {
                // 出生阶段：淡入、放大
                sizeScale = lifeProgress * 10;
                opacity = lifeProgress * 10;
            } else if (lifeProgress > 0.9) {
                // 消失阶段：淡出、缩小
                const fadeOutProgress = 1 - (lifeProgress - 0.9) / 0.1;
                sizeScale = fadeOutProgress;
                opacity = fadeOutProgress;
            } else {
                // 稳定阶段
                sizeScale = 1 + value * 2;
                opacity = 0.8 + value * 0.2;
            }
            
            // 粒子重生
            if (ages[i1] > lifetimes[i1]) {
                ages[i1] = 0;
                lifetimes[i1] = 80 + Math.random() * 120;
                
                // 随机新位置
                const layer = Math.random();
                let radius;
                if (layer < 0.33) {
                    radius = 15 + Math.random() * 15;
                } else if (layer < 0.66) {
                    radius = 30 + Math.random() * 20;
                } else {
                    radius = 50 + Math.random() * 30;
                }
                
                const theta = Math.random() * Math.PI * 2;
                const phi = Math.acos(2 * Math.random() - 1);
                
                originalPositions[i] = radius * Math.sin(phi) * Math.cos(theta);
                originalPositions[i + 1] = radius * Math.sin(phi) * Math.sin(theta);
                originalPositions[i + 2] = radius * Math.cos(phi);
                
                // 随机新轨迹类型
                trajectoryTypes[i1] = Math.floor(Math.random() * 4);
                phases[i1] = Math.random() * Math.PI * 2;
            }
            
            // 基础位置
            let x = originalPositions[i];
            let y = originalPositions[i + 1];
            let z = originalPositions[i + 2];
            
            // 多种运动轨迹
            const trajectoryType = trajectoryTypes[i1];
            const phase = phases[i1] + time * 0.5;
            
            switch (trajectoryType) {
                case 1: // 螺旋运动
                    const spiralRadius = 10 + value * 20;
                    const spiralOffset = time * 0.1;
                    x += spiralRadius * Math.sin(phase + spiralOffset);
                    y += spiralRadius * Math.cos(phase + spiralOffset);
                    z += phase * 0.5;
                    break;
                    
                case 2: // 波浪运动
                    const waveAmplitude = 5 + value * 15;
                    const waveFrequency = 0.5;
                    x += Math.sin(phase * waveFrequency) * waveAmplitude;
                    y += Math.cos(phase * waveFrequency * 0.7) * waveAmplitude;
                    z += Math.sin(phase * waveFrequency * 1.3) * waveAmplitude;
                    break;
                    
                case 3: // 轨道运动
                    const orbitRadius = 10 + value * 30;
                    const orbitSpeed = 0.05 + value * 0.1;
                    x += Math.cos(phase * orbitSpeed) * orbitRadius;
                    y += Math.sin(phase * orbitSpeed) * orbitRadius;
                    break;
                    
                default: // 基础运动
                    x += velocities[i] * (1 + value * 0.5);
                    y += velocities[i + 1] * (1 + value * 0.5);
                    z += velocities[i + 2] * (1 + value * 0.5);
                    break;
            }
            
            // 粒子间物理交互（简化版）
            const interactionRadius = 20;
            let forceX = 0, forceY = 0, forceZ = 0;
            let interactionCount = 0;
            
            // 随机与少量其他粒子进行交互，优化性能
            for (let j = 0; j < positions.length; j += 3 * 50) { // 每隔50个粒子检查一次
                if (i === j) continue;
                
                const dx = positions[j] - x;
                const dy = positions[j + 1] - y;
                const dz = positions[j + 2] - z;
                const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
                
                if (distance < interactionRadius && distance > 0) {
                    const force = (interactionRadius - distance) * 0.0001 * (1 + value);
                    forceX += (dx / distance) * force;
                    forceY += (dy / distance) * force;
                    forceZ += (dz / distance) * force;
                    interactionCount++;
                }
            }
            
            if (interactionCount > 0) {
                forceX /= interactionCount;
                forceY /= interactionCount;
                forceZ /= interactionCount;
                
                x += forceX;
                y += forceY;
                z += forceZ;
            }
            
            // 应用音频强度影响
            const audioScale = 1 + audioIntensity * 0.5;
            x *= audioScale;
            y *= audioScale;
            z *= audioScale;
            
            // 直接更新位置
            positions[i] = x;
            positions[i + 1] = y;
            positions[i + 2] = z;
            
            // 丰富的颜色变化
            const hue = (value + i1 / (positions.length / 3) + time * 0.1) % 1;
            const saturation = 0.7 + Math.max(value, 0.3) * 0.3;
            const lightness = 0.4 + Math.max(value, 0.2) * 0.4;
            this.tempColor.setHSL(hue, saturation, lightness);
            
            // 发光效果：音频值越高，颜色越亮
            const glowIntensity = value * 0.5;
            this.tempColor.r += glowIntensity;
            this.tempColor.g += glowIntensity;
            this.tempColor.b += glowIntensity;
            
            colors[i] = this.tempColor.r;
            colors[i + 1] = this.tempColor.g;
            colors[i + 2] = this.tempColor.b;
            
            // 更新粒子大小
            sizes[i1] = (1 + value * 3) * sizeScale;
            
            // 边界检查与重置
            const maxDistance = 200;
            const distance = Math.sqrt(x * x + y * y + z * z);
            
            if (distance > maxDistance) {
                // 重置到中心附近
                ages[i1] = 0;
                lifetimes[i1] = 80 + Math.random() * 120;
                
                const resetRadius = 20 + Math.random() * 20;
                const theta = Math.random() * Math.PI * 2;
                const phi = Math.acos(2 * Math.random() - 1);
                
                originalPositions[i] = resetRadius * Math.sin(phi) * Math.cos(theta);
                originalPositions[i + 1] = resetRadius * Math.sin(phi) * Math.sin(theta);
                originalPositions[i + 2] = resetRadius * Math.cos(phi);
            }
            
            // 距离衰减优化：远处的粒子透明度降低
            const distanceFactor = Math.max(0, 1 - distance / maxDistance);
            geometry.attributes.opacity.array[i1] = opacity * distanceFactor;
        }
        
        // 更新几何体属性
        geometry.attributes.position.needsUpdate = true;
        geometry.attributes.color.needsUpdate = true;
        geometry.attributes.size.needsUpdate = true;
        geometry.attributes.opacity.needsUpdate = true;
        
        // 粒子系统自身旋转
        particles.rotation.y += 0.002 + audioIntensity * 0.005;
        particles.rotation.x += 0.001 + audioIntensity * 0.003;
        
        // 根据音频强度调整材质透明度
        particles.material.opacity = 0.6 + audioIntensity * 0.4;
    }
    
    createWaveVisualizer() {
        const barCount = 128;
        const spacing = 0.8;
        const width = barCount * spacing;
        
        for (let i = 0; i < barCount; i++) {
            const geometry = new THREE.BoxGeometry(0.6, 1, 0.6);
            const material = new THREE.MeshPhysicalMaterial({
                color: new THREE.Color().setHSL(i / barCount, 0.9, 0.5),
                emissive: new THREE.Color().setHSL(i / barCount, 0.9, 0.2),
                metalness: 0.7,
                roughness: 0.3,
                clearcoat: 0.6,
                clearcoatRoughness: 0.2,
                reflectivity: 0.8
            });
            
            const bar = new THREE.Mesh(geometry, material);
            bar.position.x = (i - barCount / 2) * spacing;
            bar.position.z = 0;
            bar.castShadow = true;
            bar.receiveShadow = true;
            
            bar.userData = { index: i };
            this.scene.add(bar);
            this.visualizerObjects.push(bar);
        }
        
        const floorGeometry = new THREE.PlaneGeometry(150, 50);
        const floorMaterial = new THREE.MeshPhysicalMaterial({
            color: 0x001133,
            emissive: 0x000511,
            metalness: 0.9,
            roughness: 0.1,
            clearcoat: 0.8,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.3
        });
        const floor = new THREE.Mesh(floorGeometry, floorMaterial);
        floor.rotation.x = -Math.PI / 2;
        floor.position.y = -10;
        floor.receiveShadow = true;
        this.scene.add(floor);
        this.visualizerObjects.push(floor);
    }
    
    updateWaveVisualizer() {
        if (!this.dataArray || this.dataArray.length === 0) return;
        
        const bars = this.visualizerObjects.filter(obj => obj.userData.index !== undefined);
        
        if (!bars.length) return;
        
        bars.forEach((bar, index) => {
            const dataIndex = Math.floor((index / bars.length) * this.dataArray.length);
            const safeDataIndex = this.getSafeDataIndex(dataIndex, this.dataArray);
            const value = this.dataArray[safeDataIndex] / 255;
            
            const targetHeight = 1 + value * 25;
            bar.scale.y += (targetHeight - bar.scale.y) * 0.12;
            bar.position.y = bar.scale.y / 2;
            
            const hue = (index / bars.length + value * 0.3) % 1;
            this.updateMaterialColor(bar.material, hue, value, 0.08);
        });
    }
    


    


    
    createPolyhedraVisualizer() {
        const polyhedraCount = 20;
        const radius = 20;
        
        for (let i = 0; i < polyhedraCount; i++) {
            const angle = (i / polyhedraCount) * Math.PI * 2;
            const geometry = new THREE.IcosahedronGeometry(1);
            const hue = (i / polyhedraCount + 0.5) % 1;
            const color = new THREE.Color().setHSL(hue, 0.9, 0.55);
            const material = new THREE.MeshPhysicalMaterial({
                color: color,
                emissive: new THREE.Color().setHSL(hue, 0.9, 0.25),
                emissiveIntensity: 0.5,
                metalness: 0.8,
                roughness: 0.2,
                clearcoat: 0.6,
                clearcoatRoughness: 0.1,
                reflectivity: 0.9,
                wireframe: true
            });
            
            const polyhedron = new THREE.Mesh(geometry, material);
            polyhedron.position.x = Math.cos(angle) * radius;
            polyhedron.position.z = Math.sin(angle) * radius;
            polyhedron.position.y = 0;
            polyhedron.rotation.y = angle;
            polyhedron.castShadow = true;
            polyhedron.receiveShadow = true;
            
            polyhedron.userData = { angle, index: i, hue };
            this.scene.add(polyhedron);
            this.visualizerObjects.push(polyhedron);
        }
        
        const centerGeometry = new THREE.SphereGeometry(5, 32, 32);
        const centerMaterial = new THREE.MeshPhysicalMaterial({
            color: 0x00ffff,
            emissive: 0x004444,
            metalness: 0.9,
            roughness: 0.1,
            clearcoat: 1.0,
            clearcoatRoughness: 0.1,
            wireframe: true
        });
        const centerSphere = new THREE.Mesh(centerGeometry, centerMaterial);
        centerSphere.castShadow = true;
        this.scene.add(centerSphere);
        this.visualizerObjects.push(centerSphere);
    }
    
    updatePolyhedraVisualizer() {
        if (!this.dataArray || this.dataArray.length === 0) return;
        
        const polyhedra = this.visualizerObjects.filter(obj => obj.userData.angle !== undefined);
        const centerSphere = this.visualizerObjects.find(obj => !obj.userData.angle);
        
        if (!polyhedra.length || !centerSphere) return;
        
        polyhedra.forEach((poly, index) => {
            const dataIndex = Math.floor((index / polyhedra.length) * this.dataArray.length);
            const safeDataIndex = this.getSafeDataIndex(dataIndex, this.dataArray);
            const rawValue = this.dataArray[safeDataIndex]; // 原始值（0-255）
            const normalizedValue = rawValue / 255; // 归一化值（0-1）
            
            this.updateObjectScale(poly, rawValue, 3); // 传递原始值
            
            const hue = (index / polyhedra.length + normalizedValue * 0.3) % 1;
            this.updateMaterialColor(poly.material, hue, normalizedValue, 0.1);
            
            poly.rotation.y += 0.01 + normalizedValue * 0.05;
            poly.rotation.x += 0.005;
        });
        
        if (centerSphere) {
            const average = this.dataArray.reduce((a, b) => a + b, 0) / this.dataArray.length;
            const scale = 1 + (average / 255) * 0.5;
            centerSphere.scale.lerp(new THREE.Vector3(scale, scale, scale), 0.1);
            centerSphere.rotation.y += 0.01;
            centerSphere.rotation.x += 0.005;
        }
    }
    
    createCubeMatrixVisualizer() {
        const gridSize = 8;
        const spacing = 2.5;
        const offset = (gridSize - 1) * spacing / 2;
        
        // 创建3D立方体矩阵
        for (let x = 0; x < gridSize; x++) {
            for (let y = 0; y < gridSize; y++) {
                for (let z = 0; z < gridSize; z++) {
                    const geometry = new THREE.BoxGeometry(1.5, 1.5, 1.5);
                    // 基于3D坐标计算颜色
                    const hue = ((x + y + z) / (gridSize * 3)) % 1;
                    const material = new THREE.MeshPhysicalMaterial({
                        color: new THREE.Color().setHSL(hue, 0.9, 0.6),
                        emissive: new THREE.Color().setHSL(hue, 0.9, 0.4),
                        emissiveIntensity: 0.8,
                        metalness: 0.9,
                        roughness: 0.15,
                        clearcoat: 0.8,
                        clearcoatRoughness: 0.1,
                        reflectivity: 0.95
                    });
                    
                    const cube = new THREE.Mesh(geometry, material);
                    cube.position.x = x * spacing - offset;
                    cube.position.y = y * spacing - offset;
                    cube.position.z = z * spacing - offset;
                    cube.castShadow = true;
                    cube.receiveShadow = true;
                    
                    cube.userData = { x, y, z, originalHue: hue };
                    this.scene.add(cube);
                    this.visualizerObjects.push(cube);
                }
            }
        }
        
        // 增强中心球体效果
        const centerGeometry = new THREE.SphereGeometry(2.5, 32, 32);
        const centerMaterial = new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            emissive: 0x444444,
            emissiveIntensity: 1.0,
            metalness: 1.0,
            roughness: 0.05,
            clearcoat: 1.0,
            clearcoatRoughness: 0.0,
            wireframe: false,
            transparent: true,
            opacity: 0.8
        });
        const centerSphere = new THREE.Mesh(centerGeometry, centerMaterial);
        centerSphere.castShadow = true;
        centerSphere.userData.isCenter = true;
        this.scene.add(centerSphere);
        this.visualizerObjects.push(centerSphere);
        
        // 创建粒子系统
        const particleCount = 1000;
        const particleGeometry = new THREE.BufferGeometry();
        const particlePositions = new Float32Array(particleCount * 3);
        const particleVelocities = new Float32Array(particleCount * 3);
        
        for (let i = 0; i < particleCount * 3; i += 3) {
            // 在立方体矩阵周围随机分布粒子
            particlePositions[i] = (Math.random() - 0.5) * gridSize * spacing;
            particlePositions[i + 1] = (Math.random() - 0.5) * gridSize * spacing;
            particlePositions[i + 2] = (Math.random() - 0.5) * gridSize * spacing;
            
            // 初始化随机速度
            particleVelocities[i] = (Math.random() - 0.5) * 0.1;
            particleVelocities[i + 1] = (Math.random() - 0.5) * 0.1;
            particleVelocities[i + 2] = (Math.random() - 0.5) * 0.1;
        }
        
        particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
        
        const particleMaterial = new THREE.PointsMaterial({
            color: 0xffffff,
            size: 0.2,
            transparent: true,
            opacity: 0.8,
            emissive: 0xffffff,
            emissiveIntensity: 0.5,
            blending: THREE.AdditiveBlending
        });
        
        const particles = new THREE.Points(particleGeometry, particleMaterial);
        particles.userData = {
            isParticles: true,
            velocities: particleVelocities,
            basePositions: particlePositions.slice()
        };
        this.scene.add(particles);
        this.visualizerObjects.push(particles);
    }
    
    updateCubeMatrixVisualizer() {
        if (!this.dataArray || this.dataArray.length === 0) return;
        
        const gridSize = 8;
        const cubes = this.visualizerObjects.filter(obj => obj.userData.x !== undefined && obj.userData.y !== undefined);
        const centerSphere = this.visualizerObjects.find(obj => obj.userData.isCenter);
        const particles = this.visualizerObjects.find(obj => obj.userData.isParticles);
        
        // 计算音频强度总和，用于全局效果
        const audioIntensity = this.dataArray.reduce((sum, value) => sum + value, 0) / (this.dataArray.length * 255);
        
        // 更新立方体
        cubes.forEach((cube) => {
            const { x, y, z, originalHue } = cube.userData;
            
            // 计算立方体到中心的距离，用于波纹效果
            const centerX = gridSize / 2;
            const centerY = gridSize / 2;
            const centerZ = gridSize / 2;
            const distanceToCenter = Math.sqrt(
                Math.pow(x - centerX, 2) + 
                Math.pow(y - centerY, 2) + 
                Math.pow(z - centerZ, 2)
            );
            
            // 基于距离和音频数据计算索引，实现波纹效果
            const timeOffset = Date.now() * 0.001;
            const waveOffset = (distanceToCenter * 0.2 - timeOffset) % 1;
            const dataIndex = Math.floor(((x + y * gridSize + z * gridSize * gridSize) / (gridSize * gridSize * gridSize) + waveOffset) * this.dataArray.length);
            const safeDataIndex = this.getSafeDataIndex(dataIndex, this.dataArray);
            const value = this.dataArray[safeDataIndex] / 255;
            
            // 实现立方体的缩放效果
            const scaleFactor = 1 + value * 2.5;
            const targetScale = new THREE.Vector3(scaleFactor, scaleFactor, scaleFactor);
            cube.scale.lerp(targetScale, 0.2);
            
            // 实现立方体的旋转效果
            cube.rotation.x += value * 0.1;
            cube.rotation.y += value * 0.1;
            cube.rotation.z += value * 0.1;
            
            // 实现颜色随音频强度变化
            const hue = (originalHue + value * 0.4) % 1;
            const saturation = 0.8 + value * 0.2;
            const lightness = 0.5 + value * 0.3;
            const emissiveIntensity = 0.5 + value * 0.8;
            
            cube.material.color.setHSL(hue, saturation, lightness);
            cube.material.emissive.setHSL(hue, saturation, lightness * 0.6);
            cube.material.emissiveIntensity = emissiveIntensity;
        });
        
        // 更新中心球体
        if (centerSphere) {
            // 脉冲效果
            const pulseScale = 1 + audioIntensity * 0.5;
            centerSphere.scale.lerp(new THREE.Vector3(pulseScale, pulseScale, pulseScale), 0.2);
            
            // 旋转效果
            centerSphere.rotation.x += 0.005;
            centerSphere.rotation.y += 0.005;
            
            // 颜色随音频强度变化
            const sphereHue = audioIntensity * 0.3;
            centerSphere.material.color.setHSL(sphereHue, 1.0, 0.7);
            centerSphere.material.emissive.setHSL(sphereHue, 1.0, 0.5);
            centerSphere.material.emissiveIntensity = 1.0 + audioIntensity * 1.0;
        }
        
        // 更新粒子系统
        if (particles && particles.geometry.attributes.position) {
            const positions = particles.geometry.attributes.position.array;
            const velocities = particles.userData.velocities;
            const basePositions = particles.userData.basePositions;
            
            for (let i = 0; i < positions.length; i += 3) {
                // 让粒子围绕基础位置振动
                const vibrationIntensity = audioIntensity * 3;
                positions[i] = basePositions[i] + Math.sin(Date.now() * 0.001 + i) * vibrationIntensity;
                positions[i + 1] = basePositions[i + 1] + Math.cos(Date.now() * 0.0015 + i) * vibrationIntensity;
                positions[i + 2] = basePositions[i + 2] + Math.sin(Date.now() * 0.002 + i) * vibrationIntensity;
                
                // 应用速度
                positions[i] += velocities[i];
                positions[i + 1] += velocities[i + 1];
                positions[i + 2] += velocities[i + 2];
                
                // 边界检测，反弹
                const maxDistance = 25;
                if (Math.abs(positions[i]) > maxDistance) velocities[i] *= -0.8;
                if (Math.abs(positions[i + 1]) > maxDistance) velocities[i + 1] *= -0.8;
                if (Math.abs(positions[i + 2]) > maxDistance) velocities[i + 2] *= -0.8;
            }
            
            particles.geometry.attributes.position.needsUpdate = true;
            
            // 更新粒子材质
            const particleOpacity = 0.5 + audioIntensity * 0.5;
            const particleEmissive = 0.5 + audioIntensity * 1.0;
            particles.material.opacity = particleOpacity;
            particles.material.emissiveIntensity = particleEmissive;
        }
        
        // 整个矩阵缓慢旋转
        cubes.forEach((cube) => {
            cube.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.001);
        });
    }
    
    createTunnelVisualizer() {
        const ringCount = 15;
        const radius = 6;
        
        for (let ring = 0; ring < ringCount; ring++) {
            const currentRadius = radius + ring * 3.5;
            const geometry = new THREE.RingGeometry(currentRadius, currentRadius + 2.5, 64);
            // 基于环形位置计算颜色，创造渐变效果
            const hue = (ring / ringCount + 0.2) % 1;
            const material = new THREE.MeshPhysicalMaterial({
                color: new THREE.Color().setHSL(hue, 0.95, 0.6),
                emissive: new THREE.Color().setHSL(hue, 0.95, 0.5),
                emissiveIntensity: 1.0,
                metalness: 0.95,
                roughness: 0.1,
                clearcoat: 0.9,
                clearcoatRoughness: 0.05,
                reflectivity: 1.0,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.8,
                transparent: true,
                opacity: 0.6 + (ring / ringCount) * 0.3
            });
            
            const ringMesh = new THREE.Mesh(geometry, material);
            ringMesh.position.y = ring * 2.5;
            ringMesh.rotation.x = Math.PI / 2;
            ringMesh.castShadow = true;
            ringMesh.receiveShadow = true;
            ringMesh.userData = { ring, index: ring, hue, originalRadius: currentRadius, basePositionY: ring * 2.5 };
            this.scene.add(ringMesh);
            this.visualizerObjects.push(ringMesh);
        }
        
        // 添加中心光效
        const centerGeometry = new THREE.CylinderGeometry(0.5, 0.5, 100, 32);
        const centerMaterial = new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            emissive: 0x444444,
            emissiveIntensity: 2.0,
            metalness: 0.0,
            roughness: 0.0,
            transparent: true,
            opacity: 0.3,
            side: THREE.DoubleSide
        });
        const centerCylinder = new THREE.Mesh(centerGeometry, centerMaterial);
        centerCylinder.position.y = ringCount * 1.25;
        centerCylinder.castShadow = true;
        centerCylinder.userData.isCenter = true;
        this.scene.add(centerCylinder);
        this.visualizerObjects.push(centerCylinder);
        
        // 添加粒子系统
        const particleCount = 2000;
        const particleGeometry = new THREE.BufferGeometry();
        const particlePositions = new Float32Array(particleCount * 3);
        const particleColors = new Float32Array(particleCount * 3);
        const particleSizes = new Float32Array(particleCount);
        const particleVelocities = new Float32Array(particleCount * 3);
        
        for (let i = 0; i < particleCount; i++) {
            const i3 = i * 3;
            const angle = Math.random() * Math.PI * 2;
            const distance = 15 + Math.random() * 50;
            const height = Math.random() * ringCount * 2.5;
            
            particlePositions[i3] = Math.cos(angle) * distance;
            particlePositions[i3 + 1] = height;
            particlePositions[i3 + 2] = Math.sin(angle) * distance;
            
            // 初始化随机速度
            particleVelocities[i3] = (Math.random() - 0.5) * 0.2;
            particleVelocities[i3 + 1] = (Math.random() - 0.5) * 0.2;
            particleVelocities[i3 + 2] = (Math.random() - 0.5) * 0.2;
            
            // 初始化随机颜色
            const hue = (distance / 65 + Math.random() * 0.3) % 1;
            const color = new THREE.Color().setHSL(hue, 0.9, 0.7);
            particleColors[i3] = color.r;
            particleColors[i3 + 1] = color.g;
            particleColors[i3 + 2] = color.b;
            
            // 初始化随机大小
            particleSizes[i] = 0.3 + Math.random() * 0.7;
        }
        
        particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
        particleGeometry.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));
        particleGeometry.setAttribute('size', new THREE.BufferAttribute(particleSizes, 1));
        
        const particleMaterial = new THREE.PointsMaterial({
            size: 0.5,
            vertexColors: true,
            transparent: true,
            opacity: 0.9,
            sizeAttenuation: true,
            blending: THREE.AdditiveBlending,
            emissive: 0xffffff,
            emissiveIntensity: 0.8
        });
        
        const particles = new THREE.Points(particleGeometry, particleMaterial);
        particles.userData = {
            originalPositions: particlePositions.slice(),
            velocities: particleVelocities,
            sizes: particleSizes.slice()
        };
        this.scene.add(particles);
        this.visualizerObjects.push(particles);
    }
    
    updateTunnelVisualizer() {
        if (!this.dataArray || this.dataArray.length === 0) return;
        
        const rings = this.visualizerObjects.filter(obj => obj.userData.ring !== undefined);
        const centerCylinder = this.visualizerObjects.find(obj => obj.userData.isCenter);
        const particles = this.visualizerObjects.find(obj => obj.userData.originalPositions);
        
        if (!rings.length || !particles) return;
        
        const time = this.clock.getElapsedTime();
        const average = this.dataArray.reduce((a, b) => a + b, 0) / this.dataArray.length;
        const audioIntensity = average / 255;
        const speedMultiplier = 1 + audioIntensity * 3;
        
        // 更新环形
        rings.forEach((ring, index) => {
            const dataIndex = Math.floor((index / rings.length) * this.dataArray.length);
            const safeDataIndex = this.getSafeDataIndex(dataIndex, this.dataArray);
            const value = this.dataArray[safeDataIndex] / 255;
            
            // 实现环形的旋转效果，不同环形不同速度
            const rotationSpeed = (index + 1) * 0.002 * speedMultiplier;
            ring.rotation.z += rotationSpeed;
            
            // 实现环形的缩放效果，随音频强度变化
            const scaleFactor = 1 + value * 0.8;
            ring.scale.x = scaleFactor;
            ring.scale.z = scaleFactor;
            
            // 实现复杂的波浪算法，多个波浪叠加
            const wave1 = Math.sin(time * 3 + index * 0.5) * value * 3;
            const wave2 = Math.cos(time * 2.5 - index * 0.3) * value * 2;
            const wave3 = Math.sin(time * 4 + index * 0.7) * value * 1.5;
            const combinedWave = wave1 + wave2 + wave3;
            
            // 环形位置变化，实现波浪起伏效果
            ring.position.y = ring.userData.basePositionY + combinedWave;
            
            // 实现环形的扭曲效果
            const twistAmount = Math.sin(time * 1.5 + index * 0.2) * value * 0.1;
            ring.rotation.x = Math.PI / 2 + twistAmount;
            
            // 颜色随音频和波浪变化
            const hue = (ring.userData.hue + value * 0.4 + time * 0.15) % 1;
            const saturation = 0.9 + value * 0.1;
            const lightness = 0.5 + value * 0.4;
            const emissiveIntensity = 1.0 + value * 2.0;
            
            ring.material.color.setHSL(hue, saturation, lightness);
            ring.material.emissive.setHSL(hue, saturation, lightness * 0.6);
            ring.material.emissiveIntensity = emissiveIntensity;
            ring.material.opacity = 0.6 + (index / rings.length) * 0.3 + value * 0.2;
        });
        
        // 更新中心光效
        if (centerCylinder) {
            // 中心光效脉冲效果
            const pulseScale = 1 + audioIntensity * 0.5;
            centerCylinder.scale.x = pulseScale;
            centerCylinder.scale.z = pulseScale;
            
            // 中心光效颜色变化
            const centerHue = (time * 0.2) % 1;
            centerCylinder.material.color.setHSL(centerHue, 0.8, 0.7);
            centerCylinder.material.emissive.setHSL(centerHue, 0.8, 0.5);
            centerCylinder.material.emissiveIntensity = 2.0 + audioIntensity * 2.0;
            centerCylinder.material.opacity = 0.3 + audioIntensity * 0.3;
        }
        
        // 更新粒子系统
        if (particles && particles.userData.originalPositions) {
            const positions = particles.geometry.attributes.position.array;
            const originalPositions = particles.userData.originalPositions;
            const velocities = particles.userData.velocities;
            const colors = particles.geometry.attributes.color;
            const sizes = particles.geometry.attributes.size;
            
            for (let i = 0; i < positions.length; i += 3) {
                const i1 = i / 3;
                const dataIndex = Math.floor((i1 / (positions.length / 3)) * this.dataArray.length);
                const safeDataIndex = this.getSafeDataIndex(dataIndex, this.dataArray);
                const value = this.dataArray[safeDataIndex] / 255;
                
                if (!isNaN(value)) {
                    // 粒子的螺旋运动，增强隧道感
                    const angle = Math.atan2(originalPositions[i + 2], originalPositions[i]);
                    const distance = Math.sqrt(originalPositions[i] * originalPositions[i] + originalPositions[i + 2] * originalPositions[i + 2]);
                    const spiralAngle = (i1 / (positions.length / 3)) * Math.PI * 4 + time * 0.8;
                    const spiralRadius = distance + Math.sin(time * 2 + i1 * 0.01) * value * 10;
                    
                    // 粒子位置更新
                    positions[i] = Math.cos(angle + spiralAngle) * spiralRadius;
                    positions[i + 1] = originalPositions[i + 1] + Math.sin(time * 1.5 + i1 * 0.02) * value * 15;
                    positions[i + 2] = Math.sin(angle + spiralAngle) * spiralRadius;
                    
                    // 粒子速度更新，实现物理运动
                    positions[i] += velocities[i] * speedMultiplier;
                    positions[i + 1] += velocities[i + 1] * speedMultiplier;
                    positions[i + 2] += velocities[i + 2] * speedMultiplier;
                    
                    // 粒子边界检测，反弹效果
                    const maxDistance = 80;
                    if (Math.abs(positions[i]) > maxDistance) velocities[i] *= -0.8;
                    if (Math.abs(positions[i + 1]) > maxDistance) velocities[i + 1] *= -0.8;
                    if (Math.abs(positions[i + 2]) > maxDistance) velocities[i + 2] *= -0.8;
                    
                    // 粒子颜色变化
                    const hue = (distance / 80 + i1 / (positions.length / 3) + value * 0.5 + time * 0.2) % 1;
                    const color = new THREE.Color().setHSL(hue, 0.9, 0.6 + value * 0.3);
                    colors.setXYZ(i1, color.r, color.g, color.b);
                    
                    // 粒子大小变化，随音频强度变化
                    sizes.setX(i1, particles.userData.sizes[i1] + value * 0.5);
                }
            }
            
            particles.geometry.attributes.position.needsUpdate = true;
            particles.geometry.attributes.color.needsUpdate = true;
            particles.geometry.attributes.size.needsUpdate = true;
            
            // 粒子系统旋转，增强隧道感
            particles.rotation.y += 0.005 + audioIntensity * 0.01;
        }
    }
    

    createRingWaveVisualizer() {
        const ringCount = 8;
        const barsPerRing = 64;
        
        for (let ring = 0; ring < ringCount; ring++) {
            const radius = 8 + ring * 7;
            
            for (let i = 0; i < barsPerRing; i++) {
                const angle = (i / barsPerRing) * Math.PI * 2;
                const geometry = new THREE.BoxGeometry(0.4, 1, 0.4);
                // 基于环形和索引计算颜色
                const hue = (ring / ringCount + i / barsPerRing) / 2;
                const material = new THREE.MeshPhysicalMaterial({
                    color: new THREE.Color().setHSL(hue, 0.95, 0.6),
                    emissive: new THREE.Color().setHSL(hue, 0.95, 0.5),
                    emissiveIntensity: 1.2,
                    metalness: 0.9,
                    roughness: 0.15,
                    clearcoat: 0.8,
                    clearcoatRoughness: 0.1,
                    reflectivity: 0.95
                });
                
                const bar = new THREE.Mesh(geometry, material);
                bar.position.x = Math.cos(angle) * radius;
                bar.position.z = Math.sin(angle) * radius;
                bar.rotation.y = -angle;
                bar.castShadow = true;
                bar.receiveShadow = true;
                
                bar.userData = { angle, ring, index: i, originalHue: hue, baseRadius: radius };
                this.scene.add(bar);
                this.visualizerObjects.push(bar);
            }
        }
        
        // 添加中心效果
        const centerGeometry = new THREE.SphereGeometry(2, 32, 32);
        const centerMaterial = new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            emissive: 0x444444,
            emissiveIntensity: 1.5,
            metalness: 1.0,
            roughness: 0.05,
            clearcoat: 1.0,
            clearcoatRoughness: 0.0,
            wireframe: false,
            transparent: true,
            opacity: 0.8
        });
        const centerSphere = new THREE.Mesh(centerGeometry, centerMaterial);
        centerSphere.castShadow = true;
        centerSphere.userData.isCenter = true;
        this.scene.add(centerSphere);
        this.visualizerObjects.push(centerSphere);
        
        // 创建粒子系统
        const particleCount = 1500;
        const particleGeometry = new THREE.BufferGeometry();
        const particlePositions = new Float32Array(particleCount * 3);
        const particleVelocities = new Float32Array(particleCount * 3);
        const particleColors = new Float32Array(particleCount * 3);
        
        for (let i = 0; i < particleCount * 3; i += 3) {
            // 在环形波浪周围随机分布粒子
            const radius = Math.random() * 60 + 5;
            const angle = Math.random() * Math.PI * 2;
            particlePositions[i] = Math.cos(angle) * radius;
            particlePositions[i + 1] = (Math.random() - 0.5) * 10;
            particlePositions[i + 2] = Math.sin(angle) * radius;
            
            // 初始化随机速度
            particleVelocities[i] = (Math.random() - 0.5) * 0.15;
            particleVelocities[i + 1] = (Math.random() - 0.5) * 0.15;
            particleVelocities[i + 2] = (Math.random() - 0.5) * 0.15;
            
            // 初始化随机颜色
            const hue = Math.random();
            const color = new THREE.Color().setHSL(hue, 0.8, 0.6);
            particleColors[i] = color.r;
            particleColors[i + 1] = color.g;
            particleColors[i + 2] = color.b;
        }
        
        particleGeometry.setAttribute('position', new THREE.BufferAttribute(particlePositions, 3));
        particleGeometry.setAttribute('color', new THREE.BufferAttribute(particleColors, 3));
        
        const particleMaterial = new THREE.PointsMaterial({
            size: 0.3,
            vertexColors: true,
            transparent: true,
            opacity: 0.8,
            emissive: 0xffffff,
            emissiveIntensity: 0.8,
            blending: THREE.AdditiveBlending
        });
        
        const particles = new THREE.Points(particleGeometry, particleMaterial);
        particles.userData = {
            isParticles: true,
            velocities: particleVelocities,
            basePositions: particlePositions.slice()
        };
        this.scene.add(particles);
        this.visualizerObjects.push(particles);
    }
    
    updateRingWaveVisualizer() {
        if (!this.dataArray || this.dataArray.length === 0) return;
        
        const bars = this.visualizerObjects.filter(obj => obj.userData.angle !== undefined);
        const centerSphere = this.visualizerObjects.find(obj => obj.userData.isCenter);
        const particles = this.visualizerObjects.find(obj => obj.userData.isParticles);
        const ringCount = 8;
        const barsPerRing = 64;
        
        // 计算音频强度总和，用于全局效果
        const audioIntensity = this.dataArray.reduce((sum, value) => sum + value, 0) / (this.dataArray.length * 255);
        const time = Date.now() * 0.001;
        
        bars.forEach((bar) => {
            const { ring, index, originalHue, baseRadius } = bar.userData;
            
            // 实现复杂的波浪算法，多个波浪叠加
            const wave1 = Math.sin(time * 2 + (ring * 0.5) + (index / barsPerRing) * Math.PI * 4);
            const wave2 = Math.cos(time * 1.5 - (ring * 0.3) + (index / barsPerRing) * Math.PI * 6);
            const wave3 = Math.sin(time * 3 + (ring * 0.7) - (index / barsPerRing) * Math.PI * 2);
            
            // 音频数据映射
            const dataIndex = Math.floor(((ring * barsPerRing + index) / (ringCount * barsPerRing)) * this.dataArray.length);
            const safeDataIndex = this.getSafeDataIndex(dataIndex, this.dataArray);
            const audioValue = this.dataArray[safeDataIndex] / 255;
            
            // 综合波浪值和音频值
            const combinedValue = (audioValue * 0.7 + (wave1 + wave2 + wave3) * 0.1) * 0.8;
            
            // 条形高度变化
            const targetHeight = 1 + combinedValue * 25;
            bar.scale.y += (targetHeight - bar.scale.y) * 0.3;
            bar.position.y = bar.scale.y / 2;
            
            // 条形摆动效果
            const swingAngle = Math.sin(time * 4 + ring + index * 0.1) * combinedValue * 0.3;
            bar.rotation.x = swingAngle;
            
            // 条形旋转效果
            bar.rotation.z += combinedValue * 0.2;
            
            // 环形旋转效果，不同环形不同速度
            const rotationSpeed = (ring + 1) * 0.002 * (1 + audioIntensity * 0.5);
            const newAngle = bar.userData.angle + rotationSpeed;
            bar.userData.angle = newAngle;
            
            // 更新条形位置，实现环形旋转
            const radius = baseRadius + Math.sin(time + ring) * 2;
            bar.position.x = Math.cos(newAngle) * radius;
            bar.position.z = Math.sin(newAngle) * radius;
            bar.rotation.y = -newAngle;
            
            // 颜色随音频和波浪变化
            const hue = (originalHue + combinedValue * 0.5 + time * 0.1) % 1;
            const saturation = 0.85 + combinedValue * 0.2;
            const lightness = 0.5 + combinedValue * 0.4;
            const emissiveIntensity = 0.8 + combinedValue * 1.5;
            
            bar.material.color.setHSL(hue, saturation, lightness);
            bar.material.emissive.setHSL(hue, saturation, lightness * 0.6);
            bar.material.emissiveIntensity = emissiveIntensity;
        });
        
        // 更新中心球体
        if (centerSphere) {
            // 脉冲效果
            const pulseScale = 1 + audioIntensity * 0.8;
            centerSphere.scale.lerp(new THREE.Vector3(pulseScale, pulseScale, pulseScale), 0.2);
            
            // 旋转效果
            centerSphere.rotation.x += 0.01;
            centerSphere.rotation.y += 0.01;
            
            // 颜色随音频强度变化
            const sphereHue = audioIntensity * 0.5;
            centerSphere.material.color.setHSL(sphereHue, 1.0, 0.7);
            centerSphere.material.emissive.setHSL(sphereHue, 1.0, 0.5);
            centerSphere.material.emissiveIntensity = 1.0 + audioIntensity * 1.5;
        }
        
        // 更新粒子系统
        if (particles && particles.geometry.attributes.position) {
            const positions = particles.geometry.attributes.position.array;
            const velocities = particles.userData.velocities;
            const basePositions = particles.userData.basePositions;
            
            for (let i = 0; i < positions.length; i += 3) {
                // 让粒子围绕基础位置振动
                const vibrationIntensity = audioIntensity * 5;
                positions[i] = basePositions[i] + Math.sin(time * 2 + i * 0.01) * vibrationIntensity;
                positions[i + 1] = basePositions[i + 1] + Math.cos(time * 1.5 + i * 0.01) * vibrationIntensity;
                positions[i + 2] = basePositions[i + 2] + Math.sin(time * 2.5 + i * 0.01) * vibrationIntensity;
                
                // 应用速度
                positions[i] += velocities[i];
                positions[i + 1] += velocities[i + 1];
                positions[i + 2] += velocities[i + 2];
                
                // 边界检测，反弹
                const maxDistance = 80;
                if (Math.abs(positions[i]) > maxDistance) velocities[i] *= -0.8;
                if (Math.abs(positions[i + 1]) > maxDistance) velocities[i + 1] *= -0.8;
                if (Math.abs(positions[i + 2]) > maxDistance) velocities[i + 2] *= -0.8;
            }
            
            particles.geometry.attributes.position.needsUpdate = true;
            
            // 更新粒子材质
            const particleOpacity = 0.5 + audioIntensity * 0.5;
            const particleEmissive = 0.5 + audioIntensity * 1.5;
            particles.material.opacity = particleOpacity;
            particles.material.emissiveIntensity = particleEmissive;
        }
    }
    
    createGalaxyVisualizer() {
        // 使用可调节参数或默认值
        const armCount = this.galaxyConfig?.armCount || 4;
        const starsPerArm = this.galaxyConfig?.starsPerArm || 1000;
        const particleCount = armCount * starsPerArm;
        const geometry = new THREE.BufferGeometry();
        
        // 添加更多属性数组
        const positions = new Float32Array(particleCount * 3);
        const colors = new Float32Array(particleCount * 3);
        const sizes = new Float32Array(particleCount);
        const velocities = new Float32Array(particleCount * 3);
        const ages = new Float32Array(particleCount);
        const lifetimes = new Float32Array(particleCount);
        const trajectoryTypes = new Float32Array(particleCount); // 0: spiral, 1: orbit, 2: wave, 3: explosion
        const phases = new Float32Array(particleCount);
        const opacities = new Float32Array(particleCount);
        const glowIntensities = new Float32Array(particleCount);
        // 新增：轨道进动相关属性
        const precessionAngles = new Float32Array(particleCount); // 进动角度
        const precessionRates = new Float32Array(particleCount); // 进动速率
        const eccentricity = new Float32Array(particleCount); // 轨道偏心率
        const periapsisAngles = new Float32Array(particleCount); // 近心点角度
        // 新增：尾迹相关属性
        const trailLengths = new Float32Array(particleCount); // 尾迹长度
        const trailPositions = []; // 尾迹位置数组，每个粒子保存多个历史位置
        for (let i = 0; i < particleCount; i++) {
            trailPositions[i] = [];
        }
        
        // 对数螺旋参数
        const a = 1.5; // 螺旋紧密程度
        const b = 0.3; // 螺旋张开程度
        
        // 获取当前时间，用于动态色彩生成
        const time = this.clock.getElapsedTime();
        
        for (let arm = 0; arm < armCount; arm++) {
            for (let i = 0; i < starsPerArm; i++) {
                const index = (arm * starsPerArm + i) * 3;
                const i1 = arm * starsPerArm + i;
                
                // 粒子在旋臂上的位置比例
                const t = i / starsPerArm;
                
                // 螺旋角度
                const spiralAngle = t * Math.PI * 8; // 螺旋圈数
                const armAngle = (arm / armCount) * Math.PI * 2; // 旋臂之间的角度差
                const angle = armAngle + spiralAngle;
                
                // 对数螺旋公式：r = a * e^(b * θ)
                const radius = a * Math.exp(b * spiralAngle);
                
                // 密度梯度：中心区域密度高，外围区域逐渐降低
                const densityFactor = Math.exp(-t * this.galaxyConfig.densityGradient);
                
                // 旋臂厚度变化：中心区域较厚，外围区域逐渐变薄
                const armThickness = this.galaxyConfig.armThickness * (1 - t * 0.8);
                
                // 随机分布，但限制在旋臂厚度内
                const spread = (Math.random() - 0.5) * 3 * armThickness;
                const verticalSpread = (Math.random() - 0.5) * 2 * armThickness;
                
                // 初始位置
                const x = Math.cos(angle) * radius + spread;
                const y = verticalSpread;
                const z = Math.sin(angle) * radius + spread;
                
                positions[index] = x;
                positions[index + 1] = y;
                positions[index + 2] = z;
                
                // 增强的色彩渐变和动态色彩
                let hue, saturation, lightness;
                
                // 色彩基数，随时间变化
                const colorBase = (time * 0.1 + arm * 0.1) % 1;
                
                // 基于位置、速度和时间的复杂色彩生成
                if (this.galaxyConfig?.colorScheme === 'rainbow') {
                    // 彩虹系：更丰富的色彩变化
                    hue = (t * 0.5 + arm * 0.1 + colorBase + Math.random() * 0.2) % 1;
                    saturation = 0.9 + Math.random() * 0.1;
                    lightness = 0.5 + Math.random() * 0.4;
                } else {
                    // 其他色系：基于音频的动态色彩
                    const colorSchemeBase = {
                        'red': 0.0,
                        'green': 0.3,
                        'blue': 0.6
                    }[this.galaxyConfig?.colorScheme || 'blue'] || 0.6;
                    
                    // 基于位置和速度的色彩变化
                    hue = (colorSchemeBase + t * 0.2 + arm * 0.05 + colorBase + Math.random() * 0.15) % 1;
                    saturation = 0.8 + Math.random() * 0.2;
                    lightness = 0.3 + (1 - t) * 0.6 + Math.random() * 0.3;
                }
                
                const color = new THREE.Color().setHSL(hue, saturation, lightness);
                colors[index] = color.r;
                colors[index + 1] = color.g;
                colors[index + 2] = color.b;
                
                // 粒子大小：中心区域更大，边缘区域更小
                const sizeFactor = 1 - t * 0.6;
                sizes[i1] = (Math.random() * 2 + 1) * sizeFactor;
                
                // 初始速度：基于开普勒定律，离中心越远，速度越慢
                const orbitalSpeed = Math.sqrt(100 / Math.max(radius, 1)) * 0.005;
                const speedFactor = 0.8 + Math.random() * 0.4;
                velocities[index] = -Math.sin(angle) * orbitalSpeed * speedFactor;
                velocities[index + 1] = (Math.random() - 0.5) * 0.01;
                velocities[index + 2] = Math.cos(angle) * orbitalSpeed * speedFactor;
                
                // 生命周期
                ages[i1] = Math.random() * 100;
                lifetimes[i1] = 80 + Math.random() * 220;
                
                // 多样化的粒子轨迹类型
                // 0: spiral, 1: orbit, 2: wave, 3: explosion, 4: random
                trajectoryTypes[i1] = Math.floor(Math.random() * 5);
                
                // 随机相位
                phases[i1] = Math.random() * Math.PI * 2;
                
                // 初始不透明度
                opacities[i1] = 0.8 + Math.random() * 0.2;
                
                // 发光强度：中心区域更强
                glowIntensities[i1] = 0.5 + (1 - t) * 0.5 + Math.random() * 0.3;
                
                // 新增：轨道进动属性初始化
                precessionAngles[i1] = Math.random() * Math.PI * 2; // 随机初始进动角度
                // 进动速率：离中心越远，进动越慢
                precessionRates[i1] = (Math.random() * 0.0001 + 0.00005) * (1 - t * 0.8);
                // 轨道偏心率：小的随机值，模拟真实星系中的椭圆轨道
                eccentricity[i1] = Math.random() * 0.2;
                // 近心点角度：随机初始角度
                periapsisAngles[i1] = Math.random() * Math.PI * 2;
                
                // 新增：尾迹长度初始化，优化性能
                trailLengths[i1] = 3 + Math.random() * 7; // 限制尾迹长度在3-10之间，减少内存占用
            }
        }
        
        // 设置几何体属性
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
        
        // 增强的材质设置，添加更强的发光效果
        const material = new THREE.PointsMaterial({
            size: 1.2,
            vertexColors: true,
            transparent: true,
            opacity: 0.9,
            sizeAttenuation: true,
            blending: THREE.AdditiveBlending, // 发光效果
            depthWrite: false, // 提高性能
            alphaTest: 0.1, // 优化透明度渲染
            fog: true,
            // 增强发光效果
            emissive: 0xffffff,
            emissiveIntensity: 0.5
        });
        
        const particles = new THREE.Points(geometry, material);
        
        // 存储更多粒子属性，增强动态质量调整系统
        particles.userData = {
            originalPositions: positions.slice(),
            velocities,
            ages,
            lifetimes,
            trajectoryTypes,
            phases,
            opacities,
            glowIntensities,
            // 新增：轨道进动属性
            precessionAngles,
            precessionRates,
            eccentricity,
            periapsisAngles,
            // 新增：尾迹属性
            trailLengths,
            trailPositions,
            baseParticleCount: particleCount,
            targetParticleCount: particleCount,
            audioIntensity: 0,
            lastFrameTime: performance.now(),
            frameCount: 0,
            avgFrameTime: 16,
            updateQuality: 1.0,
            cameraDistance: 0,
            // 增强的性能监控
            deltaTimes: [],
            frameRateHistory: [],
            maxFrameRate: 0,
            minFrameRate: Infinity,
            // 质量调整参数
            qualityStepSize: 0.1,
            frameRateThresholds: {
                high: 75,
                medium: 60,
                low: 45,
                critical: 30
            },
            // 基于性能的初始质量设置
            initialQuality: this.performanceLevel === 'high' ? 1.0 : this.performanceLevel === 'medium' ? 0.7 : 0.5,
            // 粒子优化标记
            optimizedParticles: false,
            // 相机距离相关
            lastCameraDistance: 0,
            cameraDistanceFactor: 1.0,
            // 渲染优化
            shadowQuality: this.performanceLevel === 'high' ? 1.0 : 0.5,
            bloomQuality: this.performanceLevel === 'high' ? 1.0 : 0.5
        };
        
        this.scene.add(particles);
        this.visualizerObjects.push(particles);
        
        // 增强的中心球体效果
        // 显示中心球体
        const showCenter = this.galaxyConfig?.showCenter || true;
        if (showCenter) {
            // 优化中心球体，使其更像星系核心
            const centerSize = this.galaxyConfig?.centerSize || 1.0;
            const centerRadius = 4 * centerSize; // 根据配置调整大小
            const centerGeometry = new THREE.SphereGeometry(centerRadius, 64, 64);
            
            // 根据颜色方案选择中心球体颜色
            let centerColor, emissiveColor;
            const colorScheme = this.galaxyConfig?.colorScheme || 'blue';
            switch(colorScheme) {
                case 'red':
                    centerColor = 0xff4400;
                    emissiveColor = 0x882200;
                    break;
                case 'green':
                    centerColor = 0x44ff00;
                    emissiveColor = 0x228800;
                    break;
                case 'rainbow':
                    centerColor = 0xffffff;
                    emissiveColor = 0x888888;
                    break;
                case 'blue':
                default:
                    centerColor = 0xffff44;
                    emissiveColor = 0x888800;
                    break;
            }
            
            // 增强的中心球体材质
            const centerMaterial = new THREE.MeshPhysicalMaterial({
                color: centerColor,
                emissive: emissiveColor,
                emissiveIntensity: 2.5 * (this.galaxyConfig?.centerBrightness || 1.0), // 根据配置调整亮度
                metalness: 0.95,
                roughness: 0.05,
                clearcoat: 1.0,
                clearcoatRoughness: 0.05,
                wireframe: false, // 实心球体更像核心
                transparent: true,
                opacity: 0.85,
                // 添加发光效果
                glow: true,
                glowIntensity: 2.0
            });
            const centerSphere = new THREE.Mesh(centerGeometry, centerMaterial);
            
            // 保存中心球体的原始属性
            centerSphere.userData = {
                originalRadius: centerRadius,
                originalColor: centerColor,
                originalEmissiveColor: emissiveColor,
                pulseSpeed: 0.5 + Math.random() * 0.5,
                pulseAmplitude: 0.1 + Math.random() * 0.2
            };
            
            this.scene.add(centerSphere);
            this.visualizerObjects.push(centerSphere);
            
            // 添加中心球体的发光光环
            const glowRingGeometry = new THREE.TorusGeometry(centerRadius * 1.5, 1, 16, 100);
            const glowRingMaterial = new THREE.MeshBasicMaterial({
                color: centerColor,
                transparent: true,
                opacity: 0.5,
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending
            });
            const glowRing = new THREE.Mesh(glowRingGeometry, glowRingMaterial);
            glowRing.rotation.x = Math.PI / 2;
            glowRing.userData = {
                isGlowRing: true,
                originalRadius: centerRadius * 1.5,
                originalColor: centerColor
            };
            this.scene.add(glowRing);
            this.visualizerObjects.push(glowRing);
        }
    }
    
    updateGalaxyVisualizer() {
        if (!this.dataArray || this.dataArray.length === 0) return;
        
        const particles = this.visualizerObjects[0];
        const centerSphere = this.visualizerObjects[1];
        
        if (!particles || !particles.userData.originalPositions) return;
        
        // 获取几何体属性
        const geometry = particles.geometry;
        const positions = geometry.attributes.position.array;
        const originalPositions = particles.userData.originalPositions;
        const colors = geometry.attributes.color.array;
        const sizes = geometry.attributes.size.array;
        
        // 获取粒子属性
            const velocities = particles.userData.velocities;
            const ages = particles.userData.ages;
            const lifetimes = particles.userData.lifetimes;
            const trajectoryTypes = particles.userData.trajectoryTypes;
            const phases = particles.userData.phases;
            const opacities = particles.userData.opacities;
            const glowIntensities = particles.userData.glowIntensities;
            // 新增：获取轨道进动属性
            const precessionAngles = particles.userData.precessionAngles;
            const precessionRates = particles.userData.precessionRates;
            const eccentricity = particles.userData.eccentricity;
            const periapsisAngles = particles.userData.periapsisAngles;
            // 新增：获取尾迹属性
            const trailLengths = particles.userData.trailLengths;
            const trailPositions = particles.userData.trailPositions;
        
        const time = this.clock.getElapsedTime();
        
        // 计算音频强度
        const audioIntensity = this.dataArray.reduce((a, b) => a + b, 0) / this.dataArray.length / 255;
        particles.userData.audioIntensity = audioIntensity;
        
        // 星系整体旋转
        const galaxyRotationSpeed = 0.005;
        const galaxyRotationAngle = time * galaxyRotationSpeed;
        
        // 星系旋臂波动效果
        const armWaveAmplitude = 0.5 + audioIntensity * 1.5;
        const armWaveFrequency = 0.3 + audioIntensity * 0.5;
        
        // 增强的中心球体效果
        if (centerSphere) {
            // 中心球体旋转
            centerSphere.rotation.y += 0.02;
            centerSphere.rotation.x += 0.01;
            
            // 中心球体脉冲动画
            if (centerSphere.userData) {
                const pulseSpeed = centerSphere.userData.pulseSpeed || 0.5;
                const pulseAmplitude = centerSphere.userData.pulseAmplitude || 0.1;
                const pulseScale = 1 + Math.sin(time * pulseSpeed) * pulseAmplitude;
                centerSphere.scale.setScalar(pulseScale);
                
                // 动态发光强度
                const emissiveIntensity = 2.5 + Math.sin(time * pulseSpeed * 2) * 1.0;
                centerSphere.material.emissiveIntensity = emissiveIntensity;
                
                // 动态透明度
                const opacity = 0.7 + Math.sin(time * pulseSpeed * 3) * 0.15;
                centerSphere.material.opacity = opacity;
            }
        }
        
        // 更新发光光环效果
        const glowRing = this.visualizerObjects.find(obj => obj.userData?.isGlowRing);
        if (glowRing) {
            // 光环旋转
            glowRing.rotation.z += 0.01;
            
            // 光环脉冲效果
            const pulseScale = 1 + Math.sin(time * 0.3) * 0.1;
            glowRing.scale.setScalar(pulseScale);
            
            // 光环透明度变化
            const opacity = 0.3 + Math.sin(time * 0.5) * 0.2;
            glowRing.material.opacity = opacity;
        }
        
        // 增强的帧率监控和动态质量调整
        const currentTime = performance.now();
        const deltaTime = currentTime - particles.userData.lastFrameTime;
        particles.userData.lastFrameTime = currentTime;
        particles.userData.frameCount++;
        
        // 计算更准确的平均帧率（滑动窗口平均）
        particles.userData.deltaTimes = particles.userData.deltaTimes || [];
        particles.userData.deltaTimes.push(deltaTime);
        if (particles.userData.deltaTimes.length > 60) { // 保留最近60帧的数据
            particles.userData.deltaTimes.shift();
        }
        
        // 每30帧更新一次质量设置
        if (particles.userData.frameCount % 30 === 0) {
            // 计算平均帧时间
            const avgDeltaTime = particles.userData.deltaTimes.reduce((sum, dt) => sum + dt, 0) / particles.userData.deltaTimes.length;
            const currentFps = Math.min(1000 / avgDeltaTime, 120);
            
            // 更新帧率历史
            particles.userData.frameRateHistory.push(currentFps);
            if (particles.userData.frameRateHistory.length > 10) {
                particles.userData.frameRateHistory.shift();
            }
            
            // 更新最大和最小帧率
            particles.userData.maxFrameRate = Math.max(particles.userData.maxFrameRate, currentFps);
            particles.userData.minFrameRate = Math.min(particles.userData.minFrameRate, currentFps);
            
            // 计算平均帧率
            const avgFps = particles.userData.frameRateHistory.reduce((sum, fps) => sum + fps, 0) / particles.userData.frameRateHistory.length;
            
            // 基于帧率历史的质量调整策略
            const thresholds = particles.userData.frameRateThresholds;
            const qualityStep = particles.userData.qualityStepSize;
            
            // 动态调整更新质量
            if (avgFps < thresholds.critical) { // 低于30fps，紧急降低质量
                particles.userData.updateQuality = Math.max(0.1, particles.userData.updateQuality - qualityStep * 2);
            } else if (avgFps < thresholds.low) { // 低于45fps，降低质量
                particles.userData.updateQuality = Math.max(0.2, particles.userData.updateQuality - qualityStep);
            } else if (avgFps > thresholds.high) { // 高于75fps，提高质量
                particles.userData.updateQuality = Math.min(1.0, particles.userData.updateQuality + qualityStep);
            } else if (avgFps > thresholds.medium) { // 高于60fps，缓慢提高质量
                particles.userData.updateQuality = Math.min(1.0, particles.userData.updateQuality + qualityStep * 0.5);
            }
            // 中间状态保持当前质量
        }
        
        const updateQuality = particles.userData.updateQuality;
        
        // 基于质量计算更新间隔，支持更平滑的质量等级
        const baseUpdateStep = 4;
        const updateStep = Math.max(1, Math.floor(baseUpdateStep / updateQuality));
        
        // 计算相机距离，用于优化渲染
        const cameraDistance = this.camera.position.distanceTo(new THREE.Vector3(0, 0, 0));
        particles.userData.cameraDistance = cameraDistance;
        
        // 相机距离变化检测和优化
        const cameraDistanceChange = Math.abs(cameraDistance - particles.userData.lastCameraDistance);
        if (cameraDistanceChange > 5) {
            // 相机距离变化显著，调整渲染参数
            particles.userData.lastCameraDistance = cameraDistance;
            particles.userData.cameraDistanceFactor = Math.max(0.3, 1.5 - cameraDistance / 100);
        }
        
        // 基于相机距离的粒子大小调整
        const cameraDistanceFactor = particles.userData.cameraDistanceFactor;
        
        // 根据质量和相机距离调整粒子目标数量
        const baseParticleCount = particles.userData.baseParticleCount;
        const particleCountFactor = 0.5 + updateQuality * 0.5; // 0.5x 到 1x
        const cameraFactor = cameraDistanceFactor;
        const audioFactor = audioIntensity * 800 * updateQuality;
        const targetCount = Math.floor(baseParticleCount * particleCountFactor * cameraFactor + audioFactor);
        particles.userData.targetParticleCount = Math.min(targetCount, baseParticleCount * 1.8);
        
        // 基于性能的阴影质量调整
        if (this.renderer) {
            this.renderer.shadowMap.enabled = updateQuality > 0.5;
        }
        
        // 遍历所有粒子，根据updateQuality调整更新频率
        const cameraFar = this.config.camera.far;
        
        for (let i = 0; i < positions.length; i += 3 * updateStep) {
            const i1 = Math.floor(i / 3);
            
            // 只更新当前应更新的粒子数量
            if (i1 >= particles.userData.targetParticleCount) continue;
            
            // 粒子剔除：跳过距离相机太远的粒子
            const particleDistance = Math.sqrt(positions[i] * positions[i] + positions[i + 1] * positions[i + 1] + positions[i + 2] * positions[i + 2]);
            if (particleDistance > cameraFar * 0.8) continue;
            
            // 获取音频数据
            const dataIndex = Math.floor((i1 / particles.userData.targetParticleCount) * this.dataArray.length);
            const safeDataIndex = this.getSafeDataIndex(dataIndex, this.dataArray);
            const value = this.dataArray[safeDataIndex] / 255;
            const rawValue = this.dataArray[safeDataIndex]; // 原始音频值（0-255）
            
            if (isNaN(value)) continue;
            
            // 更新粒子年龄
            ages[i1] += 0.5 * updateQuality;
            
            // 粒子生命周期管理
            let lifeProgress = ages[i1] / lifetimes[i1];
            let lifeScale = 1;
            let opacity = 1;
            
            if (lifeProgress < 0.15) {
                // 出生阶段：淡入、放大，更平滑的过渡
                lifeScale = Math.pow(lifeProgress / 0.15, 2) * 1.2;
                opacity = Math.pow(lifeProgress / 0.15, 1.5);
            } else if (lifeProgress > 0.85) {
                // 消失阶段：淡出、缩小，更平滑的过渡
                const fadeOutProgress = 1 - (lifeProgress - 0.85) / 0.15;
                lifeScale = Math.pow(fadeOutProgress, 1.5) * 0.8;
                opacity = Math.pow(fadeOutProgress, 2);
            } 
            
            // 粒子重生
            if (ages[i1] > lifetimes[i1]) {
                ages[i1] = 0;
                lifetimes[i1] = 80 + Math.random() * 220;
                
                // 基于原始螺旋结构重新生成位置
                const arm = Math.floor(i1 / (this.galaxyConfig?.starsPerArm || 1000));
                const armIndex = i1 % (this.galaxyConfig?.starsPerArm || 1000);
                const t = armIndex / (this.galaxyConfig?.starsPerArm || 1000);
                
                // 螺旋参数
                const a = 1.5;
                const b = 0.3;
                const spiralAngle = t * Math.PI * 8;
                const armAngle = (arm / (this.galaxyConfig?.armCount || 4)) * Math.PI * 2;
                const angle = armAngle + spiralAngle;
                const radius = a * Math.exp(b * spiralAngle);
                
                // 密度梯度和旋臂厚度
                const densityFactor = Math.exp(-t * (this.galaxyConfig?.densityGradient || 1.5));
                const armThickness = (this.galaxyConfig?.armThickness || 1.0) * (1 - t * 0.8);
                const spread = (Math.random() - 0.5) * 3 * armThickness;
                const verticalSpread = (Math.random() - 0.5) * 2 * armThickness;
                
                // 重新生成位置，保持螺旋结构并添加波动效果
                const waveOffset = Math.sin(angle * armWaveFrequency + time) * armWaveAmplitude * (1 - t);
                positions[i] = Math.cos(angle) * radius + spread + waveOffset;
                positions[i + 1] = verticalSpread + Math.sin(time * 2 + armIndex * 0.1) * armWaveAmplitude * 0.5;
                positions[i + 2] = Math.sin(angle) * radius + spread + waveOffset;
                
                // 保持螺旋运动轨迹
                trajectoryTypes[i1] = 0;
                phases[i1] = Math.random() * Math.PI * 2;
                
                // 重置发光强度
                glowIntensities[i1] = 0.5 + (1 - t) * 0.5 + Math.random() * 0.3;
                
                // 新增：重置轨道进动属性
                precessionAngles[i1] = Math.random() * Math.PI * 2;
                precessionRates[i1] = (Math.random() * 0.0001 + 0.00005) * (1 - t * 0.8);
                eccentricity[i1] = Math.random() * 0.2;
                periapsisAngles[i1] = Math.random() * Math.PI * 2;
                
                // 重置尾迹
                trailPositions[i1] = [];
            }
            
            // 获取当前位置
            let x = positions[i];
            let y = positions[i + 1];
            let z = positions[i + 2];
            
            // 计算距离中心的距离
            const distanceSquared = x * x + y * y + z * z;
            const distanceFromCenter = Math.sqrt(distanceSquared);
            
            // 应用旋臂波动效果
            const particleAngle = Math.atan2(z, x);
            const armCount = this.galaxyConfig?.armCount || 4;
            const starsPerArm = this.galaxyConfig?.starsPerArm || 1000;
            const armIndex = Math.floor(particleAngle / (Math.PI * 2) * armCount);
            // 计算粒子在旋臂上的位置比例t（0-1，中心到边缘）
            const t = Math.min(1, distanceFromCenter / 100); // 简化计算，使用距离中心的距离比例
            const waveOffset = Math.sin(particleAngle * armWaveFrequency + time + armIndex) * armWaveAmplitude * (1 - t);
            const verticalWaveOffset = Math.sin(time * 2 + particleAngle) * armWaveAmplitude * 0.5;
            
            // 只对可见粒子进行完整更新，优化性能
            const visibilityThreshold = cameraDistanceFactor * 0.8;
            if (distanceFromCenter > cameraFar * visibilityThreshold) {
                // 远处粒子，简化更新
                // 只更新基本位置，不进行复杂的物理计算
                const orbitalSpeed = Math.sqrt(100 / Math.max(distanceFromCenter, 1)) * 0.002 * (this.galaxyConfig?.rotationSpeed || 1.0);
                const angle = Math.atan2(z, x);
                const rotationAngle = angle + time * orbitalSpeed;
                const cosRotation = Math.cos(rotationAngle);
                const sinRotation = Math.sin(rotationAngle);
                
                x = cosRotation * distanceFromCenter;
                z = sinRotation * distanceFromCenter;
            } else {
                // 可见粒子，完整更新
                // 更新进动角度
                precessionAngles[i1] += precessionRates[i1] * this.galaxyConfig?.rotationSpeed || 1.0;
                
                // 物理驱动的旋转：开普勒定律
                // 优化：避免重复计算Math.max
                const safeDistance = Math.max(distanceFromCenter, 1);
                const orbitalSpeed = Math.sqrt(100 / safeDistance) * 0.005 * (this.galaxyConfig?.rotationSpeed || 1.0);
                const angle = Math.atan2(z, x);
                
                // 基于偏心率计算椭圆轨道半径
                // r = a(1 - e²) / (1 + e*cos(θ))
                const eccentricityValue = eccentricity[i1];
                const trueAnomaly = angle + periapsisAngles[i1];
                const cosTrueAnomaly = Math.cos(trueAnomaly);
                const ellipticalRadiusFactor = (1 - eccentricityValue * eccentricityValue) / (1 + eccentricityValue * cosTrueAnomaly);
                const ellipticalRadius = distanceFromCenter * ellipticalRadiusFactor;
                
                // 应用进动到旋转角度
                const precessedAngle = angle + precessionAngles[i1];
                const rotationAngle = precessedAngle + time * orbitalSpeed;
                
                // 添加引力模拟
                // 优化：避免重复计算距离平方
                const gravity = 0.01 / distanceSquared;
                const attractionFactor = 1 - gravity * 0.5;
                
                // 螺旋运动叠加
                // 优化：减少时间相关的计算频率
                const phase = phases[i1] + time * 0.3;
                const spiralAmplitude = 2 + value * 8;
                const spiralFrequency = 0.005 + value * 0.01;
                
                // 预计算三角函数值，减少计算量
                const cosRotation = Math.cos(rotationAngle);
                const sinRotation = Math.sin(rotationAngle);
                const spiralPhase = phase * spiralFrequency;
                const cosSpiral = Math.cos(spiralPhase);
                const sinSpiral = Math.sin(spiralPhase);
                
                // 计算新位置，应用椭圆轨道和进动
                x = cosRotation * ellipticalRadius * attractionFactor + cosSpiral * spiralAmplitude;
                z = sinRotation * ellipticalRadius * attractionFactor + sinSpiral * spiralAmplitude;
                y += Math.sin(spiralPhase * 0.5) * 1.5;
                
                // 更新近心点角度（缓慢变化，增加轨道多样性）
                periapsisAngles[i1] += precessionRates[i1] * 0.5;
            }
            
            // 应用音频强度影响
            if (audioIntensity > 0.1) { // 只在音频强度足够大时应用
                const audioInfluence = 1 + audioIntensity * 0.3;
                x *= audioInfluence;
                y *= audioInfluence;
                z *= audioInfluence;
            }
            
            // 限制垂直运动，保持扁平星系结构
            y = Math.max(-5, Math.min(5, y));
            
            // 保存当前位置到尾迹
            trailPositions[i1].push(new THREE.Vector3(x, y, z).clone());
            // 限制尾迹长度
            if (trailPositions[i1].length > trailLengths[i1]) {
                trailPositions[i1].shift();
            }
            
            // 根据轨迹类型更新位置
            const trajectoryType = trajectoryTypes[i1];
            const phase = phases[i1] + time * 0.5;
            
            switch(trajectoryType) {
                case 0: // 螺旋运动
                    // 现有螺旋运动，保持不变
                    break;
                    
                case 1: // 轨道运动
                    // 更复杂的椭圆轨道
                    const orbitRadius = distanceFromCenter;
                    const orbitAngle = Math.atan2(z, x) + time * 0.005;
                    const eccentricityFactor = 1 + eccentricity[i1] * Math.cos(orbitAngle + periapsisAngles[i1]);
                    x = Math.cos(orbitAngle) * orbitRadius * eccentricityFactor;
                    z = Math.sin(orbitAngle) * orbitRadius * eccentricityFactor;
                    break;
                    
                case 2: // 波浪运动
                    // 在原有轨道基础上添加波浪效果
                    y += Math.sin(phase) * 2 * (1 - t);
                    x += Math.sin(phase * 0.5) * 1 * (1 - t);
                    z += Math.cos(phase * 0.5) * 1 * (1 - t);
                    break;
                    
                case 3: // 爆炸运动
                    // 从中心向外爆炸
                    const explosionSpeed = 0.05 * (1 + audioIntensity * 2);
                    const explosionAngle = Math.atan2(z, x);
                    const explosionDistance = distanceFromCenter + explosionSpeed * (1 + audioIntensity * 5);
                    x = Math.cos(explosionAngle) * explosionDistance;
                    z = Math.sin(explosionAngle) * explosionDistance;
                    break;
                    
                case 4: // 随机运动
                    // 随机方向移动
                    x += (Math.random() - 0.5) * 0.5 * (1 + audioIntensity * 2);
                    y += (Math.random() - 0.5) * 0.5 * (1 + audioIntensity * 2);
                    z += (Math.random() - 0.5) * 0.5 * (1 + audioIntensity * 2);
                    break;
            }
            
            // 应用旋臂波动效果
            x += waveOffset;
            y += verticalWaveOffset;
            z += waveOffset;
            
            // 更新位置
            positions[i] = x;
            positions[i + 1] = y;
            positions[i + 2] = z;
            
            // 距离衰减优化：远处的粒子透明度降低，大小减小
            // 优化：直接使用之前计算的distanceFromCenter，避免重复计算
            const distanceFactor = Math.max(0.05, 1 - distanceFromCenter / 120);
            
            // 优化：只对可见粒子更新颜色和大小
            if (distanceFromCenter <= cameraFar * visibilityThreshold) {
                // 基于质量的颜色更新频率
                const colorUpdateProbability = updateQuality > 0.7 ? 0.9 : updateQuality > 0.4 ? 0.6 : 0.3;
                if (value > 0.1 || Math.random() < colorUpdateProbability) {
                    // 增强的动态颜色变化
                    // 基于音频频率的颜色变化
                    const frequencyFactor = (safeDataIndex / this.dataArray.length) * 2;
                    // 基于粒子位置的基础色相
                    const baseHue = (i1 / (positions.length / 3) + time * 0.05) % 1;
                    // 基于音频强度的色相偏移
                    const audioHueShift = value * 0.6;
                    // 基于粒子轨迹类型的色相调整
                    const trajectoryHueShift = trajectoryTypes[i1] * 0.1;
                    // 综合色相
                    const hue = (baseHue + audioHueShift + trajectoryHueShift + frequencyFactor) % 1;
                    
                    // 饱和度：基于音频强度和粒子速度
                    const particleSpeed = Math.sqrt(velocities[i] * velocities[i] + velocities[i + 1] * velocities[i + 1] + velocities[i + 2] * velocities[i + 2]);
                    const saturation = 0.7 + value * 0.3 + particleSpeed * 0.1;
                    
                    // 亮度：基于音频强度和距离中心的距离
                    const lightness = 0.3 + value * 0.6 + (1 - distanceFactor) * 0.3;
                    
                    this.tempColor.setHSL(hue, saturation, lightness);
                    
                    // 增强的发光效果：基于音频值和粒子发光强度
                    const glowBoost = value * glowIntensities[i1] * 0.8 * updateQuality;
                    this.tempColor.r = Math.min(1.0, this.tempColor.r + glowBoost);
                    this.tempColor.g = Math.min(1.0, this.tempColor.g + glowBoost);
                    this.tempColor.b = Math.min(1.0, this.tempColor.b + glowBoost);
                    
                    // 色彩渐变：基于粒子位置和音频强度
                    const colorGradient = Math.sin(time * 0.2 + i1 * 0.002 + particleAngle * 0.5) * 0.2;
                    this.tempColor.r = Math.min(1.0, this.tempColor.r + colorGradient * 0.3);
                    this.tempColor.g = Math.min(1.0, this.tempColor.g + colorGradient * 0.2);
                    this.tempColor.b = Math.min(1.0, this.tempColor.b + colorGradient * 0.4);
                    
                    // 基于音频峰值的色彩爆发
                    if (value > 0.7) {
                        const burstIntensity = (value - 0.7) * 0.5;
                        this.tempColor.r = Math.min(1.0, this.tempColor.r + burstIntensity);
                        this.tempColor.g = Math.min(1.0, this.tempColor.g + burstIntensity);
                        this.tempColor.b = Math.min(1.0, this.tempColor.b + burstIntensity);
                    }
                    
                    colors[i] = this.tempColor.r;
                    colors[i + 1] = this.tempColor.g;
                    colors[i + 2] = this.tempColor.b;
                }
                
                // 动态粒子大小：随音频强度、生命周期和质量变化
                const baseSize = sizes[i1];
                // 优化：减少计算步骤，合并多个因子
                const sizeScale = 1 + (rawValue / 255) * 3; // 减少大小变化范围
                const audioPulse = Math.sin(time * 10 + i1 * 0.1) * 0.2 + 0.8;
                sizes[i1] = baseSize * sizeScale * lifeScale * distanceFactor * cameraDistanceFactor * 1.2 * audioPulse;
            } else {
                // 远处粒子，简化大小计算
                const baseSize = sizes[i1];
                sizes[i1] = baseSize * distanceFactor * cameraDistanceFactor * 0.8;
            }
        }
        
        // 更新几何体属性（优化：只在必要时更新）
        geometry.attributes.position.needsUpdate = true;
        geometry.attributes.color.needsUpdate = true;
        geometry.attributes.size.needsUpdate = true;
        
        // 粒子系统自身旋转，速度随音频强度变化（优化：减少旋转速度）
        particles.rotation.y += (0.001 + audioIntensity * 0.003) * updateQuality;
        particles.rotation.x += (0.0004 + audioIntensity * 0.0015) * updateQuality;
        
        // 更新粒子材质透明度和发光效果
        particles.material.opacity = 0.6 + audioIntensity * 0.4;
        
        // 基于质量的发光强度调整
        if (particles.material.userData && particles.material.userData.shaderUniforms) {
            particles.material.userData.shaderUniforms.glowStrength.value = this.galaxyConfig.glowIntensity * updateQuality;
        }
        
        // 中心球体效果增强
        if (centerSphere) {
            const scale = 1 + audioIntensity * 1.5;
            centerSphere.scale.lerp(new THREE.Vector3(scale, scale, scale), 0.1);
            centerSphere.rotation.y += 0.015 + audioIntensity * 0.04;
            centerSphere.rotation.x += 0.008 + audioIntensity * 0.015;
            
            // 中心球体发光强度随音频变化
            centerSphere.material.emissiveIntensity = (1.2 + audioIntensity * 1.8) * updateQuality;
            
            // 中心球体颜色随音频变化
            const centerHue = (time * 0.1 + audioIntensity * 0.3) % 1;
            centerSphere.material.color.setHSL(centerHue, 0.9, 0.7);
            centerSphere.material.emissive.setHSL(centerHue, 0.9, 0.4);
        }
    }
    
    disposeObject(obj) {
        if (!obj) return;
        
        if (obj.geometry) {
            obj.geometry.dispose();
        }
        
        if (obj.material) {
            if (Array.isArray(obj.material)) {
                obj.material.forEach(mat => this.disposeMaterial(mat));
            } else {
                this.disposeMaterial(obj.material);
            }
        }
    }
    
    disposeMaterial(material) {
        if (!material) return;
        
        material.dispose();
        
        if (material.map) material.map.dispose();
        if (material.normalMap) material.normalMap.dispose();
        if (material.roughnessMap) material.roughnessMap.dispose();
        if (material.metalnessMap) material.metalnessMap.dispose();
        if (material.emissiveMap) material.emissiveMap.dispose();
        if (material.aoMap) material.aoMap.dispose();
        if (material.alphaMap) material.alphaMap.dispose();
    }
    
    cleanup() {
        if (this.animationId) {
            cancelAnimationFrame(this.animationId);
            this.animationId = null;
        }
        
        window.removeEventListener('resize', this.onWindowResize);
        window.removeEventListener('wheel', this.onWheel);
        window.removeEventListener('keydown', this.onKeyDown);
        window.removeEventListener('click', this.onClick);
        window.removeEventListener('mousemove', this.onMouseMove);
        
        const canvas = document.getElementById('visualizer');
        if (canvas) {
            canvas.removeEventListener('mousedown', this.onMouseDown);
            canvas.removeEventListener('mousemove', this.onMouseMove);
            canvas.removeEventListener('mouseup', this.onMouseUp);
            canvas.removeEventListener('touchstart', this.onTouchStart);
            canvas.removeEventListener('touchmove', this.onTouchMove);
            canvas.removeEventListener('touchend', this.onTouchEnd);
        }
        
        this.clearVisualizerObjects();
        
        if (this.backgroundParticles) {
            this.scene.remove(this.backgroundParticles);
            this.disposeObject(this.backgroundParticles);
            this.backgroundParticles = null;
        }
        
        if (this.renderer) {
            this.renderer.dispose();
            this.renderer = null;
        }
        
        if (this.audioUrl) {
            URL.revokeObjectURL(this.audioUrl);
            this.audioUrl = null;
        }
        
        if (this.audioElement) {
            this.audioElement.pause();
            this.audioElement = null;
        }
        
        if (this.audioContext) {
            this.audioContext.close();
            this.audioContext = null;
        }
    }
    
    onWindowResize() {
        if (!this.camera || !this.renderer) return;
        
        this.camera.aspect = window.innerWidth / window.innerHeight;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(window.innerWidth, window.innerHeight);
    }
}

window.addEventListener('beforeunload', () => {
    if (window.visualizerInstance) {
        window.visualizerInstance.cleanup();
    }
});

document.addEventListener('DOMContentLoaded', () => {
    window.visualizerInstance = new MusicVisualizer();
});
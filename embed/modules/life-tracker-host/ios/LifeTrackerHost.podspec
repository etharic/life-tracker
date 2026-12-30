Pod::Spec.new do |s|
  s.name           = 'LifeTrackerHost'
  s.version        = '1.0.0'
  s.summary        = 'Reminders of an embedded Life-Tracker, scheduled by the app that carries it'
  s.license        = 'MIT'
  s.author         = 'etharic'
  s.homepage       = 'https://github.com/etharic/life-tracker'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end

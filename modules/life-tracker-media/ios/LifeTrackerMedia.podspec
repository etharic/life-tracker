Pod::Spec.new do |s|
  s.name           = 'LifeTrackerMedia'
  s.version        = '1.0.0'
  s.summary        = 'Thumbnails, and the way of originals to Google Photos'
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

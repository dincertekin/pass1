Pod::Spec.new do |s|
  s.name           = 'Pass1VaultCache'
  s.version        = '1.0.0'
  s.summary        = 'Keeps the encrypted vault in one protected file'
  s.description    = 'The offline copy of the encrypted vault, unreadable while the phone is locked and left out of backups.'
  s.author         = 'pass1'
  s.homepage       = 'https://github.com/dincertekin/pass1'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Swift/Objective-C compatibility
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
